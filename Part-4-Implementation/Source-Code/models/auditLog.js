const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema({

    employee: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        default: null
    },

    employeeName: {
        type: String,
        required: true
    },

    employeeRole: {
        type: String,
        required: true
    },

    action: {
        type: String,
        required: true
    },

    module: {
        type: String,
        required: true
    },

    method: {
        type: String,
        required: true
    },

    resource: {
        type: String,
        required: true
    },

    statusCode: {
        type: Number,
        required: true
    },

    outcome: {
        type: String,
        enum: ["success", "failed", "redirected"],
        required: true
    },

    durationMs: {
        type: Number,
        default: 0
    }

}, {
    timestamps: true
});

auditLogSchema.index({ createdAt: -1 });
auditLogSchema.index({ employee: 1, createdAt: -1 });
auditLogSchema.index({ module: 1, createdAt: -1 });
auditLogSchema.index({ outcome: 1, createdAt: -1 });

module.exports = mongoose.model(
    "AuditLog",
    auditLogSchema
);
