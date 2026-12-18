import dotenv from "dotenv";
import {
  initDatabase,
  closeDatabase,
  getSanitizedMongoTarget,
  getCollections,
  MONGO_COLLECTION_SCHEMAS,
} from "./db";

dotenv.config();

async function run() {
  console.log(`[DB Setup] Connecting to ${getSanitizedMongoTarget()}...`);
  try {
    await initDatabase();
    const cols = getCollections();
    const [userCount, positionCount, orderCount] = await Promise.all([
      cols.users.countDocuments(),
      cols.positions.countDocuments(),
      cols.orders.countDocuments(),
    ]);

    const collectionNames = Object.keys(MONGO_COLLECTION_SCHEMAS);
    console.log(
      `[DB Setup] Synchronized ${collectionNames.length} collections and indexes idempotently: ${collectionNames.join(", ")}`
    );
    console.log(
      `[DB Setup] Existing records preserved: Users: ${userCount}, Positions: ${positionCount}, Orders: ${orderCount}`
    );
    await closeDatabase();
    process.exit(0);
  } catch (err: any) {
    console.error("[DB Setup] Error synchronizing database schema:", err?.message || err);
    await closeDatabase();
    process.exit(1);
  }
}

run();
