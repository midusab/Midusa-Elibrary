const express = require('express');
const router = express.Router();
const orderController = require('../controllers/orderController');
const { auth, adminAuth, optionalAuth } = require('../middleware/auth');

// Optional auth routes — guests can quote, checkout, and inspect their own guest order via signed token
router.post('/quote', optionalAuth, orderController.quoteOrder);
router.post('/', optionalAuth, orderController.createOrder);
router.get('/my-orders', auth, orderController.getUserOrders);
router.get('/my-purchases', auth, orderController.getUserPurchases);
router.post('/:id/claim', auth, orderController.claimGuestOrder);
router.get('/:id', optionalAuth, orderController.getOrderById);
router.delete('/:id', auth, orderController.deleteUserOrder);

// Admin only routes
router.get('/admin/all', adminAuth, orderController.getAllOrders);
router.post('/admin/:id/assign', adminAuth, orderController.assignOrderToUser);
router.delete('/admin/:id', adminAuth, orderController.adminDeleteOrder);
router.put('/:id/status', adminAuth, orderController.updateOrderStatus);

module.exports = router;
