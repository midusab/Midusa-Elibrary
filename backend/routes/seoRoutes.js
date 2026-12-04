const express = require('express');
const router = express.Router();
const seoController = require('../controllers/seoController');

router.get('/page', seoController.getSeoPageData);

module.exports = router;
