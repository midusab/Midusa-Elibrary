const express = require('express');
const router = express.Router();
const bundleController = require('../controllers/bundleController');
const { adminAuth } = require('../middleware/auth');

// Public route
router.get('/', bundleController.getPublicBundles);

// Admin routes
router.get('/admin', adminAuth, bundleController.getAllBundles);
router.post('/admin', adminAuth, bundleController.saveBundle);
router.post('/admin/auto-generate', adminAuth, bundleController.autoGenerateBundles);
router.patch('/admin/:id/toggle', adminAuth, bundleController.toggleBundle);
router.delete('/admin/:id', adminAuth, bundleController.deleteBundle);

module.exports = router;
