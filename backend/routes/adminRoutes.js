const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { auth, adminAuth, optionalAuth } = require('../middleware/auth');

// Visit tracking — records pageviews, IP, location, device, and account for admin visibility
router.post('/visit', optionalAuth, adminController.recordSiteVisit);

// Protected admin routes
router.get('/users', adminAuth, adminController.getUsers);
router.get('/analytics', adminAuth, adminController.getAnalytics);
router.get('/daily-clicks', adminAuth, adminController.getDailyClicks);
router.get('/visits', adminAuth, adminController.getSiteVisits);
router.get('/authors', adminAuth, adminController.getAuthors);
router.post('/authors', adminAuth, adminController.updateAuthor);
router.put('/authors', adminAuth, adminController.updateAuthor);
router.post('/sync-bestsellers', adminAuth, adminController.autoMarkBestsellers);
router.post('/auto-price-books', adminAuth, adminController.autoPriceBooks);
router.post('/reset-revenue', adminAuth, adminController.resetRevenue);
router.post('/reset-orders', adminAuth, adminController.resetOrders);
router.post('/reset-clicks', adminAuth, adminController.resetBookClicks);

module.exports = router;
