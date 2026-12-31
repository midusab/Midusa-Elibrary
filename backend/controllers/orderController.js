const { prisma } = require('../config/database');
const paymentService = require('../payment/payment.service');
const paystack = require('../payment/paystack');
const { getDiscountedPriceForBook } = require('./flashSaleController');
const { resolveSignedPdfUrl, signGuestOrderToken, verifyGuestOrderToken } = require('../utils/pdfAccess');

const isUuid = (str) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(str || ''));

const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'midusabrian@gmail.com').trim().toLowerCase();

// Helper to resolve an authenticated user to a valid PostgreSQL UUID
async function resolveDbUserId(user) {
  if (!user) return null;
  const rawId = user.id;
  const email = user.email;

  if (isUuid(rawId)) {
    const existing = await prisma.users.findUnique({ where: { id: rawId } });
    if (existing) return existing.id;
  }

  if (email) {
    const normalizedEmail = String(email).trim().toLowerCase();
    let dbUser = await prisma.users.findUnique({ where: { email: normalizedEmail } });
    if (!dbUser) {
      dbUser = await prisma.users.create({
        data: {
          email: normalizedEmail,
          fullname: user.fullname || user.name || normalizedEmail.split('@')[0],
          avatar: user.avatar || '',
          role: user.role || 'user'
        }
      });
    }
    return dbUser.id;
  }

  return null;
}

// Shared pricing resolver used by both quoteOrder and createOrder
// Supports both single eBooks and Bundle Packs — guarantees 100% synchronization
// between cart preview, order total, and M-Pesa STK charge.
async function resolveOrderItemsPricing(items) {
  const resolvedEntries = await Promise.all(
    items.map(async (item) => {
      const qty = Math.max(1, parseInt(item.quantity, 10) || 1);
      const isBundle = Boolean(item.isBundle || item.bundleId || item.bundle_id);
      const bundleId = item.bundleId || item.bundle_id || (item.isBundle ? item.id : null);

      if (isBundle) {
        if (!bundleId || !isUuid(bundleId)) {
          const err = new Error(`Invalid bundle id format: ${bundleId}`);
          err.status = 400;
          throw err;
        }

        const bundle = await prisma.bundles.findUnique({
          where: { id: bundleId },
          include: {
            bundle_books: {
              include: { books: true },
            },
          },
        });

        if (!bundle || !bundle.is_active) {
          const err = new Error('Selected bundle pack is no longer available');
          err.status = 404;
          throw err;
        }

        const bundleBooks = (bundle.bundle_books || []).map((bb) => bb.books).filter(Boolean);
        if (bundleBooks.length === 0) {
          const err = new Error(`Bundle "${bundle.title}" contains no books`);
          err.status = 400;
          throw err;
        }

        const bundleUnitPrice = Math.max(1, Math.round(Number(bundle.bundle_price) || 0));
        const bundleLineTotal = bundleUnitPrice * qty;

        const sumIndividual = bundleBooks.reduce((s, b) => s + Math.max(1, Number(b.price) || 1), 0);
        let allocatedSum = 0;
        const bundleOrderItems = bundleBooks.map((b, idx) => {
          const isLast = idx === bundleBooks.length - 1;
          const share = isLast
            ? Math.max(1, bundleUnitPrice - allocatedSum)
            : Math.max(1, Math.round((Math.max(1, Number(b.price) || 1) / sumIndividual) * bundleUnitPrice));
          allocatedSum += share;
          return {
            book_id: b.id,
            quantity: qty,
            price: share,
          };
        });

        return {
          lineTotal: bundleLineTotal,
          orderItems: bundleOrderItems,
          quoteItem: {
            id: bundle.id,
            bundleId: bundle.id,
            isBundle: true,
            title: bundle.title,
            quantity: qty,
            price: bundleUnitPrice,
            effectivePrice: bundleUnitPrice,
            discount: Number(bundle.discount_percent) || 0,
            discountPercent: Number(bundle.discount_percent) || 0,
            flashDiscountPercent: 0,
            lineTotal: bundleLineTotal,
          },
        };
      }

      const bookId = item.bookId || item.book_id || item.id;
      if (!bookId || !isUuid(bookId)) {
        const err = new Error(`Invalid book id format: ${bookId}`);
        err.status = 400;
        throw err;
      }

      const [book, saleInfo] = await Promise.all([
        prisma.books.findUnique({ where: { id: bookId } }),
        getDiscountedPriceForBook(bookId),
      ]);

      if (!book) {
        const err = new Error(`Book with id ${bookId} not found`);
        err.status = 404;
        throw err;
      }

      const rawBookPrice = Number(book.price);
      if (!Number.isFinite(rawBookPrice) || rawBookPrice <= 0) {
        const err = new Error(`Invalid catalog price for "${book.title}". Please try again later.`);
        err.status = 400;
        throw err;
      }
      const originalPrice = Math.round(rawBookPrice);

      let finalPrice = originalPrice;
      if (saleInfo.inSale && saleInfo.discountPercent > 0) {
        const discount = Math.round(originalPrice * (saleInfo.discountPercent / 100));
        finalPrice = Math.max(1, originalPrice - discount);
      }

      const lineTotal = finalPrice * qty;
      return {
        lineTotal,
        orderItems: [
          {
            book_id: bookId,
            quantity: qty,
            price: finalPrice,
          },
        ],
        quoteItem: {
          id: bookId,
          bookId,
          isBundle: false,
          title: book.title,
          quantity: qty,
          price: originalPrice,
          effectivePrice: finalPrice,
          discount: Number(book.discount) || 0,
          discountPercent: Number(book.discount) || 0,
          flashDiscountPercent: saleInfo.inSale ? saleInfo.discountPercent : 0,
          lineTotal,
        },
      };
    })
  );

  const totalAmount = resolvedEntries.reduce((sum, entry) => sum + entry.lineTotal, 0);
  const orderItemsToCreate = resolvedEntries.flatMap((entry) => entry.orderItems);
  const quoteItems = resolvedEntries.map((entry) => entry.quoteItem);

  return {
    totalAmount: Math.round(totalAmount),
    orderItemsToCreate,
    quoteItems,
  };
}

const ZERO_DECIMAL_CURRENCIES = new Set(['KES', 'NGN', 'UGX', 'TZS', 'RWF', 'INR']);

function normalizeDisplayCurrency(code) {
  const upper = String(code || '').trim().toUpperCase();
  const supported = Array.isArray(paystack.SUPPORTED_DISPLAY_CURRENCIES)
    ? paystack.SUPPORTED_DISPLAY_CURRENCIES
    : ['KES', 'USD', 'EUR', 'GBP', 'NGN', 'ZAR', 'UGX', 'TZS', 'RWF', 'GHS', 'CAD', 'AUD', 'INR', 'AED'];
  return supported.includes(upper) ? upper : null;
}

function roundForCurrency(amount, currencyCode) {
  if (ZERO_DECIMAL_CURRENCIES.has(currencyCode)) {
    return Math.round(amount);
  }
  return Number(amount.toFixed(2));
}

// Live cart quote endpoint — synchronizes cart totals with current DB, Bundles, Flash Sale & validated FX rates
const quoteOrder = async (req, res) => {
  try {
    const { items, displayCurrency } = req.body || {};
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Cart must contain at least one item' });
    }

    const [{ totalAmount, quoteItems }, exchangeRates, requestedOrDetectedCurrency] = await Promise.all([
      resolveOrderItemsPricing(items),
      paystack.getIndicativeExchangeRates(),
      (async () => {
        const requested = normalizeDisplayCurrency(displayCurrency);
        if (requested) return requested;
        const geo = await paystack.detectVisitorGeo(req).catch(() => null);
        return normalizeDisplayCurrency(geo?.currency) || 'KES';
      })(),
    ]);

    const validatedCurrency = requestedOrDetectedCurrency || 'KES';
    const rate = validatedCurrency === 'KES' ? 1 : Number(exchangeRates[validatedCurrency]) || 1;
    const displayTotal = roundForCurrency(totalAmount * rate, validatedCurrency);
    const enrichedItems = quoteItems.map((it) => ({
      ...it,
      displayCurrency: validatedCurrency,
      displayPrice: roundForCurrency((it.effectivePrice || it.price || 0) * rate, validatedCurrency),
      displayLineTotal: roundForCurrency((it.lineTotal || 0) * rate, validatedCurrency),
    }));

    res.json({
      success: true,
      totalAmount,
      currency: 'KES',
      displayCurrency: validatedCurrency,
      exchangeRate: rate,
      displayTotal,
      items: enrichedItems,
    });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({ error: error.message || 'Failed to compute order quote' });
  }
};

// Create new order and trigger selected payment gateway (M-Pesa STK Push OR International Paystack)
const createOrder = async (req, res) => {
  try {
    const {
      items,
      phoneNumber,
      email,
      paymentMethod = 'mpesa',
      expectedTotal,
      callbackUrl,
      displayCurrency,
      chargeCurrency,
    } = req.body;

    const normalizedMethod = String(paymentMethod || 'mpesa').trim().toLowerCase();
    if (!['mpesa', 'paystack'].includes(normalizedMethod)) {
      return res.status(400).json({ error: 'Unsupported payment method. Choose mpesa or paystack.' });
    }

    if (normalizedMethod === 'paystack' && !paystack.isInternationalPaymentsEnabled()) {
      return res.status(503).json({
        error: 'International card & Paystack payments are coming soon. Please use M-Pesa for now.',
        code: 'COMING_SOON',
      });
    }

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item' });
    }

    if (normalizedMethod === 'mpesa' && (!phoneNumber || !String(phoneNumber).trim())) {
      return res.status(400).json({ error: 'M-PESA phone number is required' });
    }

    const buyerEmail = String(email || req.user?.email || '').trim().toLowerCase();
    if (normalizedMethod === 'paystack' && (!buyerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail))) {
      return res.status(400).json({ error: 'A valid email address is required for card & international checkout' });
    }

    // Resolve user ID in PostgreSQL database when signed in (optional for guest purchases)
    const dbUserId = req.user ? await resolveDbUserId(req.user) : null;

    // Calculate authoritative total amount & prepare items using shared resolver
    let totalAmount = 0;
    let orderItemsToCreate = [];
    try {
      const pricingResult = await resolveOrderItemsPricing(items);
      totalAmount = pricingResult.totalAmount;
      orderItemsToCreate = pricingResult.orderItemsToCreate;
    } catch (pricingErr) {
      return res.status(pricingErr.status || 400).json({ error: pricingErr.message });
    }

    if (totalAmount < 1) {
      return res.status(400).json({ error: 'Order total must be at least KES 1' });
    }

    if (expectedTotal !== undefined && expectedTotal !== null) {
      const parsedExpected = Math.round(Number(expectedTotal));
      if (!Number.isFinite(parsedExpected) || parsedExpected !== totalAmount) {
        return res.status(409).json({
          error: `Catalog prices were updated to KES ${totalAmount}. Please review your updated total and try again.`,
          code: 'PRICE_MISMATCH',
          updatedTotal: totalAmount,
        });
      }
    }

    // Create order in 'pending' status — payment not yet confirmed
    const order = await prisma.orders.create({
      data: {
        user_id: dbUserId,
        amount: totalAmount,
        status: 'pending',
        items: {
          create: orderItemsToCreate
        }
      },
      include: {
        items: {
          include: {
            books: true
          }
        }
      }
    });

    // Resolve customer location (city/region/country) from IP & optional client Edge geo
    const customerGeo = await paymentService.resolvePaymentCustomerGeo(req, req.body?.geo || null);

    // Trigger selected payment gateway
    let paymentInfo = null;
    if (normalizedMethod === 'paystack') {
      try {
        const validatedDisplayCurrency = normalizeDisplayCurrency(displayCurrency) || 'USD';
        const normalizedChargeCurrency =
          chargeCurrency && ['KES', 'USD'].includes(String(chargeCurrency).trim().toUpperCase())
            ? String(chargeCurrency).trim().toUpperCase()
            : null;
        paymentInfo = await paymentService.initiatePaystackPayment({
          userId: dbUserId,
          orderId: order.id,
          email: buyerEmail,
          amount: totalAmount,
          callbackUrl,
          displayCurrency: validatedDisplayCurrency,
          chargeCurrency: normalizedChargeCurrency,
          customerGeo,
        });
      } catch (psErr) {
        await prisma.orders.update({
          where: { id: order.id },
          data: { status: 'failed' }
        }).catch(() => {});
        return res.status(502).json({
          error: psErr.message || 'Unable to start Paystack international checkout. Please try again.',
        });
      }
    } else {
      try {
        paymentInfo = await paymentService.initiateMpesaPayment({
          userId: dbUserId,
          orderId: order.id,
          order,
          phoneNumber: String(phoneNumber).trim(),
          amount: totalAmount,
          customerGeo,
        });
      } catch (mpesaErr) {
        // If STK push fails, mark the order as failed (avoids foreign key deletion conflicts)
        await prisma.orders.update({
          where: { id: order.id },
          data: { status: 'failed' }
        }).catch(() => {});
        const rawError = mpesaErr.message || '';
        let cleanError = 'Unable to send M-Pesa prompt. Please verify your phone number and try again.';
        if (rawError && !rawError.toLowerCase().includes('safaricom') && !rawError.toLowerCase().includes('oauth')) {
          cleanError = rawError;
        }
        return res.status(502).json({
          error: cleanError,
        });
      }
    }

    // Format response to match frontend expectations
    const guestOrderToken = !dbUserId ? signGuestOrderToken(order.id) : null;
    const formattedOrder = {
      ...order,
      userId: order.user_id,
      guestOrderToken,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      items: (order.items || []).map(it => {
        const { books, ...rest } = it;
        return {
          ...rest,
          bookId: it.book_id,
          book: books ? {
            id: books.id,
            title: books.title,
            author: books.author,
            price: books.price,
            coverImage: books.cover_url,
            // CRITICAL: NEVER leak pdfUrl before payment confirmation
            pdfUrl: null
          } : null
        };
      }),
      // Payment tracking info for frontend polling
      payment: paymentInfo,
    };

    res.status(201).json(formattedOrder);
  } catch (error) {
    console.error('Error creating order:', error);
    res.status(500).json({ 
      error: 'Failed to create order',
      details: process.env.NODE_ENV === 'development' ? error.message : undefined 
    });
  }
};

// Get user orders
const getUserOrders = async (req, res) => {
  try {
    const dbUserId = await resolveDbUserId(req.user);
    if (!dbUserId) {
      return res.json([]);
    }

    const orders = await prisma.orders.findMany({
      where: {
        user_id: dbUserId,
        status: { in: ['completed', 'success', 'paid'] }
      },
      include: {
        items: {
          include: {
            books: true
          }
        },
        payments: {
          orderBy: { created_at: 'desc' }
        }
      },
      orderBy: {
        created_at: 'desc'
      }
    });

    const formattedOrders = await Promise.all(
      orders.map(async (order) => {
        const latestPayment = order.payments?.[0] || null;
        const isPaid = order.status === 'completed' || order.status === 'success' || order.status === 'paid';
        const formattedItems = await Promise.all(
          (order.items || []).map(async (it) => {
            const { books, ...rest } = it;
            const signedPdf = isPaid && books?.pdf_url ? await resolveSignedPdfUrl(books.pdf_url) : null;
            return {
              ...rest,
              bookId: it.book_id,
              book: books ? {
                id: books.id,
                title: books.title,
                author: books.author,
                price: books.price,
                coverImage: books.cover_url,
                pdfUrl: signedPdf
              } : null
            };
          })
        );
        return {
          ...order,
          userId: order.user_id,
          createdAt: order.created_at,
          updatedAt: order.updated_at,
          mpesaReceipt: latestPayment?.mpesa_receipt_number || null,
          phoneNumber: latestPayment?.phone_number || null,
          paymentMethod: latestPayment?.payment_method || 'mpesa',
          paymentStatus: latestPayment?.status || order.status,
          transactionDate: latestPayment?.transaction_date || order.created_at,
          payment: latestPayment ? {
            id: latestPayment.id,
            status: latestPayment.status,
            amount: latestPayment.amount,
            currency: latestPayment.currency,
            phoneNumber: latestPayment.phone_number,
            mpesaReceipt: latestPayment.mpesa_receipt_number,
            transactionDate: latestPayment.transaction_date,
            resultDesc: latestPayment.result_desc,
          } : null,
          items: formattedItems
        };
      })
    );

    res.json(formattedOrders);
  } catch (error) {
    console.error('Error fetching orders:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
};

// Get single order by ID
const getOrderById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const dbUserId = req.user ? await resolveDbUserId(req.user) : null;
    const isAdmin = req.user?.role === 'admin' || (req.user?.email && req.user.email.trim().toLowerCase() === ADMIN_EMAIL);
    const guestToken = req.header('x-guest-order-token') || req.query?.guestToken || '';
    const hasValidGuestToken = Boolean(guestToken && verifyGuestOrderToken(id, guestToken));

    if (!isAdmin && !dbUserId && !hasValidGuestToken) {
      return res.status(403).json({ error: 'Access denied. You do not have permission to view this order.' });
    }

    const where = isAdmin || hasValidGuestToken ? { id } : { id, user_id: dbUserId };

    const order = await prisma.orders.findFirst({
      where,
      include: {
        items: {
          include: {
            books: true
          }
        }
      }
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const isPaid = order.status === 'completed' || order.status === 'success';
    const formattedItems = await Promise.all(
      (order.items || []).map(async (it) => {
        const { books, ...rest } = it;
        const signedPdf = isPaid && books?.pdf_url ? await resolveSignedPdfUrl(books.pdf_url) : null;
        return {
          ...rest,
          bookId: it.book_id,
          book: books ? {
            id: books.id,
            title: books.title,
            author: books.author,
            price: books.price,
            coverImage: books.cover_url,
            pdfUrl: signedPdf
          } : null
        };
      })
    );
    const formattedOrder = {
      ...order,
      userId: order.user_id,
      createdAt: order.created_at,
      updatedAt: order.updated_at,
      items: formattedItems
    };

    res.json(formattedOrder);
  } catch (error) {
    console.error('Error fetching order:', error);
    res.status(500).json({ error: 'Failed to fetch order' });
  }
};

// Update order status (Admin only)
const updateOrderStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const ALLOWED_STATUSES = ['pending', 'completed', 'failed', 'cancelled'];
    if (!status || !ALLOWED_STATUSES.includes(String(status).toLowerCase())) {
      return res.status(400).json({ error: 'Invalid order status value' });
    }

    const order = await prisma.orders.update({
      where: { id },
      data: { status: String(status).toLowerCase() }
    });

    res.json(order);
  } catch (error) {
    console.error('Error updating order status:', error);
    res.status(500).json({ error: 'Failed to update order status' });
  }
};

// Get all orders (Admin only)
const getAllOrders = async (req, res) => {
  try {
    const { page = 1, limit = 100, status, channel } = req.query;
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 100));
    const skip = (safePage - 1) * safeLimit;

    const where = {};
    if (status && status !== 'all') {
      where.status = status;
    }

    const normalizedChannel = String(channel || 'all').trim().toLowerCase();
    if (normalizedChannel === 'paystack') {
      where.payments = { some: { payment_method: 'paystack' } };
    } else if (normalizedChannel === 'mpesa') {
      where.payments = { some: { payment_method: { not: 'paystack' } } };
    }

    const [orders, total] = await Promise.all([
      prisma.orders.findMany({
        where,
        skip,
        take: safeLimit,
        include: {
          users: {
            select: {
              id: true,
              fullname: true,
              email: true
            }
          },
          items: {
            include: {
              books: true
            }
          },
          payments: {
            orderBy: { created_at: 'desc' }
          }
        },
        orderBy: {
          created_at: 'desc'
        }
      }),
      prisma.orders.count({ where })
    ]);

    const formattedOrders = orders.map(order => {
      const paymentList = order.payments || [];
      const primaryPayment =
        paymentList.find(p => p.status === 'completed') || paymentList[0] || null;
      const rawMethod = String(primaryPayment?.payment_method || 'mpesa').trim().toLowerCase();
      const paymentChannel = rawMethod === 'paystack' || rawMethod.startsWith('paystack')
        ? 'paystack'
        : 'mpesa';

      return {
        ...order,
        user: order.users,
        createdAt: order.created_at,
        updatedAt: order.updated_at,
        paymentMethod: primaryPayment?.payment_method || 'mpesa',
        paymentChannel,
        paymentChannelLabel: paymentChannel === 'paystack' ? 'Paystack' : 'M-Pesa Till',
        paymentReference: primaryPayment?.mpesa_receipt_number || primaryPayment?.checkout_request_id || null,
        phoneNumber: primaryPayment?.phone_number || null,
        payment: primaryPayment ? {
          id: primaryPayment.id,
          paymentMethod: primaryPayment.payment_method,
          channel: paymentChannel,
          channelLabel: paymentChannel === 'paystack' ? 'Paystack' : 'M-Pesa Till',
          status: primaryPayment.status,
          amount: Number(primaryPayment.amount) || 0,
          currency: primaryPayment.currency || 'KES',
          phoneNumber: primaryPayment.phone_number || null,
          reference: primaryPayment.mpesa_receipt_number || primaryPayment.checkout_request_id || null,
          mpesaReceipt: primaryPayment.mpesa_receipt_number || null,
          resultDesc: primaryPayment.result_desc || null,
          transactionDate: primaryPayment.transaction_date || primaryPayment.created_at,
          createdAt: primaryPayment.created_at,
        } : null,
        items: (order.items || []).map(it => {
          const { books, ...rest } = it;
          return {
            ...rest,
            bookId: it.book_id,
            book: books ? {
              id: books.id,
              title: books.title,
              author: books.author,
              price: books.price,
              coverImage: books.cover_url,
              pdfUrl: books.pdf_url
            } : null
          };
        })
      };
    });

    res.json({
      orders: formattedOrders,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages: Math.ceil(total / safeLimit),
        pages: Math.ceil(total / safeLimit)
      }
    });
  } catch (error) {
    console.error('Error fetching all orders:', error);
    res.status(500).json({ error: 'Failed to fetch orders' });
  }
};

// Get all purchased books for the authenticated user (Backend Access Controlled)
const getUserPurchases = async (req, res) => {
  try {
    const dbUserId = await resolveDbUserId(req.user);
    if (!dbUserId) {
      return res.json([]);
    }

    const purchases = await prisma.purchases.findMany({
      where: { user_id: dbUserId },
      include: {
        books: {
          include: {
            categories: true
          }
        },
        orders: {
          select: {
            status: true
          }
        },
        payments: {
          select: {
            status: true,
            result_code: true
          }
        }
      },
      orderBy: { created_at: 'desc' }
    });

    // 🔒 STRICT VERIFICATION: Exclude any purchase linked to an unconfirmed, failed, or cancelled order/payment
    const validPurchases = purchases.filter(p => {
      if (!p.books || !p.books.pdf_url) return false;
      // If linked to payment, payment MUST be completed with result_code 0
      if (p.payments && (p.payments.status !== 'completed' || p.payments.result_code !== 0)) return false;
      // If linked to order, order MUST NOT be failed or cancelled or pending
      if (p.orders && (p.orders.status === 'failed' || p.orders.status === 'cancelled' || p.orders.status === 'pending')) return false;
      return true;
    });

    const books = await Promise.all(
      validPurchases.map(async (p) => ({
        id: p.books.id,
        title: p.books.title,
        author: p.books.author,
        description: p.books.description || '',
        category: p.books.categories?.name || '',
        coverImage: p.books.cover_url || '',
        pdfUrl: await resolveSignedPdfUrl(p.books.pdf_url || ''),
        price: p.books.price,
        rating: p.books.rating ? parseFloat(p.books.rating) : 0,
        purchasedAt: p.created_at,
        purchaseId: p.id
      }))
    );

    res.json(books);
  } catch (error) {
    console.error('Error fetching user purchases:', error);
    res.status(500).json({ error: 'Failed to fetch user purchases' });
  }
};

// Delete an order from history (user-initiated, non-completed orders only)
const deleteUserOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const dbUserId = await resolveDbUserId(req.user);
    if (!dbUserId) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    // Fetch the order and confirm ownership
    const order = await prisma.orders.findFirst({
      where: { id, user_id: dbUserId }
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    // Block deletion of completed/paid orders — they are permanent receipts
    if (order.status === 'completed' || order.status === 'success') {
      return res.status(403).json({
        error: 'Completed orders cannot be deleted. They serve as your permanent payment receipt.'
      });
    }

    // Delete related records first (order_items, payments) then the order
    await prisma.$transaction([
      prisma.order_items.deleteMany({ where: { order_id: id } }),
      prisma.payments.deleteMany({ where: { order_id: id } }),
      prisma.orders.delete({ where: { id } }),
    ]);

    res.json({ success: true, message: 'Order removed from history.' });
  } catch (error) {
    console.error('Error deleting order:', error);
    res.status(500).json({ error: 'Failed to delete order' });
  }
};

// Claim a completed Guest M-Pesa Express order into the authenticated user's permanent library
const claimGuestOrder = async (req, res) => {
  try {
    const { id } = req.params;
    const guestOrderToken =
      req.body?.guestOrderToken || req.header('x-guest-order-token') || '';

    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    if (!verifyGuestOrderToken(id, guestOrderToken)) {
      return res.status(403).json({ error: 'Invalid or expired guest order token.' });
    }

    const dbUserId = await resolveDbUserId(req.user);
    if (!dbUserId) {
      return res.status(401).json({ error: 'Sign in required to save books to your library.' });
    }

    const order = await prisma.orders.findUnique({
      where: { id },
      include: {
        items: true,
        payments: { orderBy: { created_at: 'desc' }, take: 1 },
      },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }
    if (order.user_id && order.user_id !== dbUserId) {
      return res.status(403).json({ error: 'This order is already linked to another account.' });
    }
    if (order.status !== 'completed' && order.status !== 'success') {
      return res.status(400).json({ error: 'Only completed orders can be saved to your library.' });
    }

    const latestPayment = order.payments?.[0] || null;

    await prisma.orders.update({
      where: { id: order.id },
      data: { user_id: dbUserId },
    });

    if (latestPayment && !latestPayment.user_id) {
      await prisma.payments.update({
        where: { id: latestPayment.id },
        data: { user_id: dbUserId },
      });
    }

    for (const item of order.items || []) {
      await prisma.purchases.upsert({
        where: {
          user_id_book_id: {
            user_id: dbUserId,
            book_id: item.book_id,
          },
        },
        update: {
          order_id: order.id,
          payment_id: latestPayment?.id || null,
          price: item.price || 0,
        },
        create: {
          user_id: dbUserId,
          book_id: item.book_id,
          order_id: order.id,
          payment_id: latestPayment?.id || null,
          price: item.price || 0,
        },
      });
    }

    return res.json({
      success: true,
      message: 'Your purchased eBooks have been saved to My Library!',
      savedCount: (order.items || []).length,
    });
  } catch (error) {
    console.error('Error claiming guest order:', error);
    return res.status(500).json({ error: 'Failed to save order to your library.' });
  }
};

// Admin-only: assign an orphaned/guest completed order to a user account by email
const assignOrderToUser = async (req, res) => {
  try {
    const { id } = req.params;
    const targetEmail = String(req.body?.email || '').trim().toLowerCase();

    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }
    if (!targetEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      return res.status(400).json({ error: 'Valid customer email is required' });
    }

    let user = await prisma.users.findUnique({ where: { email: targetEmail } });
    if (!user) {
      user = await prisma.users.create({
        data: {
          email: targetEmail,
          fullname: targetEmail.split('@')[0],
          role: 'user',
        },
      });
    }

    const order = await prisma.orders.findUnique({
      where: { id },
      include: {
        items: true,
        payments: { orderBy: { created_at: 'desc' }, take: 1 },
      },
    });
    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const latestPayment = order.payments?.[0] || null;

    await prisma.orders.update({
      where: { id: order.id },
      data: { user_id: user.id },
    });

    if (latestPayment) {
      await prisma.payments.update({
        where: { id: latestPayment.id },
        data: { user_id: user.id },
      });
    }

    if (order.status === 'completed' || order.status === 'success') {
      await Promise.all(
        (order.items || []).map((item) =>
          prisma.purchases.upsert({
            where: {
              user_id_book_id: {
                user_id: user.id,
                book_id: item.book_id,
              },
            },
            update: {
              order_id: order.id,
              payment_id: latestPayment?.id || null,
              price: item.price || 0,
            },
            create: {
              user_id: user.id,
              book_id: item.book_id,
              order_id: order.id,
              payment_id: latestPayment?.id || null,
              price: item.price || 0,
            },
          })
        )
      );
    }

    return res.json({
      success: true,
      message: `Order assigned to ${user.email} and unlocked in My Library.`,
      user: { id: user.id, email: user.email, fullname: user.fullname },
    });
  } catch (error) {
    console.error('Error assigning order to user:', error);
    return res.status(500).json({ error: 'Failed to assign order to user' });
  }
};

// Admin-only: delete any order (including related purchases, payments, and order_items)
const adminDeleteOrder = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || !isUuid(id)) {
      return res.status(400).json({ error: 'Invalid order ID' });
    }

    const order = await prisma.orders.findUnique({
      where: { id },
      include: {
        payments: { select: { id: true } },
      },
    });

    if (!order) {
      return res.status(404).json({ error: 'Order not found' });
    }

    const paymentIds = (order.payments || []).map((p) => p.id);
    const purchaseWhere =
      paymentIds.length > 0
        ? { OR: [{ order_id: id }, { payment_id: { in: paymentIds } }] }
        : { order_id: id };

    await prisma.$transaction([
      prisma.purchases.deleteMany({ where: purchaseWhere }),
      prisma.order_items.deleteMany({ where: { order_id: id } }),
      prisma.payments.deleteMany({ where: { order_id: id } }),
      prisma.orders.delete({ where: { id } }),
    ]);

    return res.json({ success: true, message: 'Order deleted.' });
  } catch (error) {
    console.error('Error deleting order (admin):', error);
    return res.status(500).json({ error: 'Failed to delete order' });
  }
};

module.exports = {
  quoteOrder,
  createOrder,
  getUserOrders,
  getUserPurchases,
  getOrderById,
  updateOrderStatus,
  getAllOrders,
  deleteUserOrder,
  claimGuestOrder,
  assignOrderToUser,
  adminDeleteOrder
};
