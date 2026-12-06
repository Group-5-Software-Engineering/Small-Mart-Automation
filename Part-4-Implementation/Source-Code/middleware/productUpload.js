const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { randomUUID } = require("crypto");

const uploadDirectory = path.join(
    __dirname,
    "../public/images/products"
);

// Ensure the image directory exists
fs.mkdirSync(uploadDirectory, { recursive: true });

// Temporarily store uploaded files in memory
const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1,
        fields: 20
    },

    fileFilter: (req, file, callback) => {
        const allowedTypes = [
            "image/jpeg",
            "image/png",
            "image/webp"
        ];

        if (!allowedTypes.includes(file.mimetype)) {
            return callback(
                new Error("Only JPG, PNG and WebP images are allowed.")
            );
        }

        callback(null, true);
    }
});

// Check the actual file signature
function getImageExtension(buffer) {
    if (
        buffer.length >= 8 &&
        buffer.subarray(0, 8).equals(
            Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
        )
    ) {
        return ".png";
    }

    if (
        buffer.length >= 3 &&
        buffer[0] === 255 &&
        buffer[1] === 216 &&
        buffer[2] === 255
    ) {
        return ".jpg";
    }

    if (
        buffer.length >= 12 &&
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    ) {
        return ".webp";
    }

    return null;
}

// Process product image upload
function productUpload(req, res, next) {
    upload.single("image")(req, res, async (error) => {
        const isEdit = req.method === "PUT";

        function showError(message) {
            return res.status(400).render(
                isEdit ? "products/edit" : "products/new",
                {
                    user: req.user,
                    product: {
                        ...(req.body || {}),
                        _id: req.params.id
                    },
                    error: message,
                    activePage: "products"
                }
            );
        }

        if (error) {
            return showError(
                error.code === "LIMIT_FILE_SIZE"
                    ? "Image must be smaller than 5 MB."
                    : error.message
            );
        }

        if (!req.file) {
            return next();
        }

        const extension = getImageExtension(req.file.buffer);

        if (!extension) {
            return showError("Please select a valid image file.");
        }

        const filename = `product-${randomUUID()}${extension}`;

        try {
            await fs.promises.writeFile(
                path.join(uploadDirectory, filename),
                req.file.buffer,
                { flag: "wx" }
            );

            req.uploadedImagePath =
                `/images/products/${filename}`;

            next();

        } catch (error) {
            next(error);
        }
    });
}

// Remove newly uploaded image if saving the product fails
async function removeUploadedImage(req) {
    if (!req.uploadedImagePath) return;

    const filename = path.basename(req.uploadedImagePath);

    if (!filename.startsWith("product-")) return;

    try {
        await fs.promises.unlink(
            path.join(uploadDirectory, filename)
        );
    } catch (error) {
        if (error.code !== "ENOENT") {
            console.error("Image cleanup failed:", error.message);
        }
    }
}

module.exports = {
    productUpload,
    removeUploadedImage
};