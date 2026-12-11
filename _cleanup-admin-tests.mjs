import "dotenv/config";
import mongoose from "mongoose";
import Registration from "./models/Registration.js";

try {
  await mongoose.connect(process.env.MONGO_URI, {
    serverSelectionTimeoutMS: 20000,
  });

  const before = await Registration.countDocuments({});
  const deletion = await Registration.deleteMany({
    studentId: /^ADMINUI-|^ADMINTEST-|^STATUSUI-|^STATUSAPI-/,
  });
  const remaining = await Registration.find({})
    .select({ studentId: 1, status: 1, _id: 0 })
    .lean();

  console.log(
    JSON.stringify(
      {
        database: mongoose.connection.name,
        docsBefore: before,
        deletedTestDocs: deletion.deletedCount,
        remaining,
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
  process.exit(0);
} catch (error) {
  console.log(JSON.stringify({ error: error.message }, null, 2));
  process.exit(1);
}
