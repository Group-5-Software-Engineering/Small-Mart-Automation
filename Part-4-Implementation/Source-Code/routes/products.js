const express = require("express");
const router = express.Router();

const productController =
    require("../controllers/productController");

const {
    isLoggedIn,
    authorize
} = require("../middleware/auth");

const {
    productUpload
} = require("../middleware/productUpload");

// Only managers can manage the product catalog
router.use(isLoggedIn, authorize("manager"));

// Display products
router.get("/", productController.index);

// Display add product form
router.get("/new", productController.newProduct);

// Create product with optional image
router.post(
    "/",
    productUpload,
    productController.create
);

// Display edit product form
router.get("/:id/edit", productController.edit);

// Update product with optional new image
router.put(
    "/:id",
    productUpload,
    productController.update
);

// Activate or deactivate product
router.post(
    "/:id/status",
    productController.toggleStatus
);

module.exports = router;