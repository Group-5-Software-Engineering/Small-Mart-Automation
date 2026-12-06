# Small Mart Automation — Installation Guide

**University:** Algoma University  
**Course:** COSC-3506-F01X – Software Engineering Project  
**Group:** Group 5

## 1. System Requirements

- Windows 10 or Windows 11
- Node.js 24 LTS or a compatible newer version
- npm
- MongoDB Community Server
- MongoDB Shell (mongosh)
- MongoDB Database Tools
- Git
- Visual Studio Code
- Web browser

MongoDB Compass is optional but recommended for database inspection.

## 2. Clone the Repository

```powershell
git clone https://github.com/Group-5-Software-Engineering/Small-Mart-Automation.git
```

Navigate to the application directory:

```powershell
cd Small-Mart-Automation
cd Part-4-Implementation
cd Source-Code
```

## 3. Install Dependencies

```powershell
npm ci
```

## 4. Configure MongoDB

Install MongoDB Community Server and MongoDB Shell.

The application requires a MongoDB replica set because sales, returns and inventory operations use multi-document transactions.

Open PowerShell as Administrator and check the MongoDB service:

```powershell
Get-Service MongoDB
```

Locate the MongoDB configuration file, mongod.cfg, in the installed MongoDB Server directory.

Add the following configuration if replication is not already configured:

```yaml
replication:
  replSetName: rs0
```

Preserve all existing database storage and network settings.

Restart the MongoDB service:

```powershell
Restart-Service MongoDB
```

For a new, uninitialized replica set, run:

```powershell
mongosh --eval "rs.initiate()"
```

Verify the replica set status:

```powershell
mongosh --eval "rs.status().members.map(m => ({name:m.name,state:m.stateStr}))"
```

The local MongoDB instance should report PRIMARY.

Do not reinitialize an existing replica set.

## 5. Environment Configuration

Create a local environment file:

```powershell
Copy-Item .env.example .env
```

Generate a secure session secret:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Open the .env file and replace the placeholder session secret with the generated value.

The environment configuration should contain:

```env
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/smallMartAutomation?replicaSet=rs0
SESSION_SECRET=your_generated_secure_secret
```

Never upload the actual .env file to GitHub.

## 6. Restore the Demonstration Database

The application requires existing employee accounts, roles, products and other demonstration records.

Obtain the demonstration database backup supplied separately with the project submission.

Install MongoDB Database Tools and ensure mongorestore is available.

For a fresh local database, restore the supplied backup:

```powershell
mongorestore --uri="mongodb://127.0.0.1:27017/?replicaSet=rs0" --nsInclude="smallMartAutomation.*" --nsExclude="smallMartAutomation.sessions" "PATH_TO_DATABASE_BACKUP"
```

Replace PATH_TO_DATABASE_BACKUP with the actual backup directory.

Do not restore over an existing database without first making a backup.

Verify the database using MongoDB Compass or MongoDB Shell.

## 7. Start the Application

For normal execution:

```powershell
npm start
```

For development mode with automatic restart:

```powershell
npm run dev
```

Expected server messages include:

- MongoDB connected successfully
- Server running at http://localhost:3000
- Small Mart Automation started
- Audit Log Middleware enabled
- Offline Synchronization routes enabled

## 8. Access the Application

Open a web browser and navigate to:

http://localhost:3000

## 9. Demonstration Accounts

| Role | Email |
|---|---|
| Manager | manager@smallmart.com |
| Cashier | cashier@smallmart.com |
| Inventory Clerk | inventory@smallmart.com |

Demonstration passwords are provided separately to authorized evaluators.

## 10. System Verification

After logging in, verify the following modules:

- Product management
- Inventory receiving and stock monitoring
- Point-of-sale checkout
- Sales history and receipts
- Returns and refunds
- Customer and loyalty management
- Supplier and purchase management
- Employee management
- Reports and CSV export
- Audit logs
- Offline sales synchronization
- Role-based authorization

## 11. Testing

The tests directory contains individual JavaScript test scripts.

Use a separate test database when executing tests that modify records. Review each test's database configuration before running it.

## 12. Troubleshooting

### MongoDB Connection Error

Check whether the MongoDB service is running and verify the MONGO_URI configuration.

### Transaction Error

Ensure the MongoDB replica set is initialized and its member is PRIMARY.

### Missing Node.js Module

Run npm ci again from the Source-Code directory.

### Port Already in Use

Stop the existing application instance or configure another available port in the .env file.

### Tax Rate Not Configured

Ensure every active product SKU has an applicable tax configuration in config/tax.js.

### Login Failure

Verify that the demonstration database was restored and that the employee account is active.

## 13. Current Limitations

The application is intended for academic demonstration. Payment processing is simulated. Offline sales are stored as local drafts and require successful synchronization before completion.

New product SKUs currently require manual tax configuration. Additional security, deployment and performance testing is required before commercial use.