const Product = require("../models/product");

const {
    removeUploadedImage
} = require("../middleware/productUpload");

// Extract and validate permitted product fields
function productData(body) {
    const data = {
        sku: String(body.sku || "").trim(),
        name: String(body.name || "").trim(),
        category: String(body.category || "").trim(),
        price: Number(body.price),
        reorderThreshold: Number(body.reorderThreshold),
        description: String(body.description || "").trim()
    };

    const barcode = String(body.barcode || "").trim();

    if (barcode) {
        data.barcode = barcode;
    }

    if (
        !data.sku ||
        !data.name ||
        !data.category ||
        body.price === "" ||
        body.reorderThreshold === "" ||
        !Number.isFinite(data.price) ||
        data.price < 0 ||
        !Number.isInteger(data.reorderThreshold) ||
        data.reorderThreshold < 0
    ) {
        throw new Error("Please enter valid product details.");
    }

    return data;
}

// Display and search products
exports.index = async (req, res, next) => {
    try {
        const search = String(req.query.search || "").trim();

        const filter = {};

        if (search) {
            const escaped = search.replace(
                /[.*+?^${}()|[\]\\]/g,
                "\\$&"
            );

            filter.$or = [
                { name: { $regex: escaped, $options: "i" } },
                { sku: { $regex: escaped, $options: "i" } },
                { category: { $regex: escaped, $options: "i" } },
                { barcode: { $regex: escaped, $options: "i" } }
            ];
        }

        const products = await Product.find(filter)
            .sort({ createdAt: -1 });

        res.render("products/index", {
            user: req.user,
            products,
            search,
            activePage: "products"
        });

    } catch (error) {
        next(error);
    }
};

// Display add product form
exports.newProduct = (req, res) => {
    res.render("products/new", {
        user: req.user,
        product: {},
        error: null,
        activePage: "products"
    });
};

// Save new product
exports.create = async (req, res) => {
    try {
        const data = productData(req.body);

        await Product.create({
            ...data,

            image: req.uploadedImagePath ||
                "/images/products/default-product.png",

            quantity: 0,
            status: "active"
        });

        res.redirect("/products");

    } catch (error) {
        await removeUploadedImage(req);

        res.status(400).render("products/new", {
            user: req.user,
            product: req.body || {},
            error: error.code === 11000
                ? "SKU or barcode already exists."
                : "Unable to save. Check your product details.",
            activePage: "products"
        });
    }
};

// Display edit form
exports.edit = async (req, res, next) => {
    try {
        const product = await Product.findById(req.params.id);

        if (!product) {
            return res.status(404).send("Product not found");
        }

        res.render("products/edit", {
            user: req.user,
            product,
            error: null,
            activePage: "products"
        });

    } catch (error) {
        next(error);
    }
};

// Update product details
exports.update = async (req, res) => {
    let existingProduct = null;

    try {
        existingProduct = await Product.findById(
            req.params.id
        );

        if (!existingProduct) {
            await removeUploadedImage(req);

            return res.status(404).send("Product not found");
        }

        const data = productData(req.body);

        // Only change image when a new image is uploaded
        if (req.uploadedImagePath) {
            data.image = req.uploadedImagePath;
        }

        const update = {
            $set: data
        };

        if (!data.barcode) {
            update.$unset = {
                barcode: 1
            };
        }

        const product = await Product.findByIdAndUpdate(
            req.params.id,
            update,
            {
                runValidators: true,
                new: true
            }
        );

        if (!product) {
            await removeUploadedImage(req);

            return res.status(404).send("Product not found");
        }

        res.redirect("/products");

    } catch (error) {
        await removeUploadedImage(req);

        res.status(400).render("products/edit", {
            user: req.user,

            product: {
                ...(req.body || {}),
                _id: req.params.id,

                image: existingProduct
                    ? existingProduct.image
                    : "/images/products/default-product.png"
            },

            error: error.code === 11000
                ? "SKU or barcode already exists."
                : "Unable to update. Check product details.",

            activePage: "products"
        });
    }
};

// Deactivate or reactivate a product
exports.toggleStatus = async (req, res, next) => {
    try {
        const product = await Product.findById(req.params.id);

        if (!product) {
            return res.status(404).send("Product not found");
        }

        product.status = product.status === "active"
            ? "inactive"
            : "active";

        await product.save();

        res.redirect("/products");

    } catch (error) {
        next(error);
    }
};