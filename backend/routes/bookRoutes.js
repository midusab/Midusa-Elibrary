const express = require('express');
const router = express.Router();
const bookController = require('../controllers/bookController');
const { auth, adminAuth } = require('../middleware/auth');

// Public routes
router.get('/', bookController.getBooks);
router.get('/featured', bookController.getFeaturedBooks);
router.get('/bestsellers', bookController.getBestsellerBooks);
router.get('/author/:name', bookController.getAuthorByName);
router.get('/admin/all', adminAuth, bookController.getAdminBooks);
router.get('/:id', bookController.getBookById);
router.get('/:id/access', auth, bookController.verifyBookAccess);
router.post('/:id/click', bookController.recordBookClick);

// Admin only routes
router.post('/pricing-preview', adminAuth, bookController.getPricingPreview);
router.post('/', adminAuth, bookController.createBook);
router.put('/:id', adminAuth, bookController.updateBook);
router.delete('/:id', adminAuth, bookController.deleteBook);

module.exports = router;
