# Small Mart Automation

## Project Information

**University:** Algoma University  
**Course:** COSC-3506-F01X – Software Engineering Project  
**Group:** Group 5  
**Project:** Small Mart Automation

## Team Members

- Uttam Magar
- Mausam Bista
- Karina Thapa
- Vaibhav Arora
- Malik Wasif

## Project Overview

Small Mart Automation is a web-based retail management system designed to automate the daily operations of small retail stores. The system integrates product management, inventory tracking, point-of-sale transactions, customer loyalty, purchasing, employee management, reporting and offline sales synchronization into a centralized application.

## System Objectives

- Reduce manual work and inventory discrepancies.
- Automate sales and inventory transactions.
- Monitor stock levels and product expiry dates.
- Improve customer management through loyalty rewards.
- Support role-based access control.
- Maintain transaction consistency and accountability.
- Support offline sales drafts and synchronization.

## System Modules

| Module | Description |
|---|---|
| Authentication | Employee login and role-based authorization |
| Product Management | Add, edit, search and manage products and images |
| Inventory Management | Stock receiving, batch tracking, expiry monitoring and stock alerts |
| Point of Sale | Product checkout, tax calculation, payment recording and receipt generation |
| Returns and Refunds | Return validation, refund calculation and inventory restoration |
| Customer Management | Customer registration and purchase history |
| Loyalty Management | Points earning, redemption and return adjustments |
| Supplier Management | Supplier registration and product associations |
| Purchase Management | Purchase order creation, approval and stock receiving |
| Employee Management | Employee registration, roles and account management |
| Reporting | Sales, inventory, purchase and customer reports |
| Audit Logs | Monitoring employee activities and application requests |
| Offline Synchronization | Local sales drafts and synchronization after connectivity is restored |

## User Roles

### Manager

Manages products, suppliers, purchase orders, employees, reports and audit logs.

### Cashier

Processes sales, registers customers, manages loyalty transactions, processes returns and synchronizes offline sales drafts.

### Inventory Clerk

Receives stock, monitors inventory, manages product batches and checks low-stock and expiry information.

## Technologies Used

- Node.js
- Express.js
- MongoDB
- Mongoose
- EJS
- HTML5
- CSS3
- JavaScript
- Chart.js
- Luxon
- Multer
- bcryptjs
- Express Session
- Git and GitHub

## System Architecture

The application follows the Model-View-Controller architecture with a separate service layer for business logic.

- Models: Database schemas and relationships.
- Views: User interfaces developed using EJS.
- Controllers: Request handling and response generation.
- Routes: Application endpoints.
- Services: Business logic and transaction processing.
- Middleware: Authentication, authorization, auditing and image uploads.
- Patterns: Reusable design pattern implementation.

## Design Pattern

The Observer Design Pattern is implemented to monitor inventory changes.

The StockSubject notifies registered observers after successful inventory transactions.

The observers include:

- LowStockObserver
- InventoryActivityObserver

The implementation supports separation of concerns and reduces coupling between inventory operations and notification logic.

## Database

MongoDB is used as the application database. A replica set is required to support multi-document transactions for operations such as sales, returns and inventory receiving.

## Installation

Refer to INSTALLATION_GUIDE.md for database configuration, dependency installation and application startup instructions.

## Running the Application

After completing the installation and environment configuration:

```bash
npm install
npx nodemon app.js
```

Open the application at:

http://localhost:3000

## Testing

The tests directory contains test scripts covering sales, inventory transactions, customers, loyalty, returns, purchasing, employees, reports, audit logs and offline synchronization.

State-changing tests should be executed using a separate test database.

## Current Limitations

- The application is intended for academic demonstration.
- Payment transactions are simulated.
- Offline functionality supports locally stored guest cash sales drafts.
- Offline drafts require successful synchronization before finalizing transactions.
- New product SKUs currently require an applicable tax configuration.
- Production deployment requires additional security and performance testing.

## Project Documentation

The repository contains documentation for project requirements, system design, implementation, design patterns, effort estimation, project tracking and risk management.

## Academic Purpose

This project was developed as part of the Software Engineering Project course at Algoma University.