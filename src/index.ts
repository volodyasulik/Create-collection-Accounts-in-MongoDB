import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import { MongoClient, ObjectId } from "mongodb";
import { z } from "zod";

const app = express();
app.use(express.json());

const mongoUri = process.env.MONGODB_URI;
const mongoDbName = process.env.MONGODB_DB;

const baseModelSchema = z.object({
  createdAt: z.date(),
  updatedAt: z.date(),
});

const accountPayloadSchema = z
  .object({
    name: z.string(),
    scope: z.enum(["account", "prospect", "child"]),
  })
  .strict();

const accountSchema = baseModelSchema
  .extend({
    name: z.string(),
    scope: z.enum(["account", "prospect", "child"]),
  })
  .extend({
    _id: z.instanceof(ObjectId).optional(),
  });

type Account = z.infer<typeof accountSchema>;
type AccountPayload = z.infer<typeof accountPayloadSchema>;

const validateBody =
  (schema: typeof accountPayloadSchema) =>
  (req: Request, res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ errors: parsed.error.issues });
    }
    req.body = parsed.data;
    return next();
  };

const client = new MongoClient(mongoUri!);
let initialized = false;

const getAccountsCollection = async () => {
  if (!initialized) {
    await client.connect();
    const db = client.db(mongoDbName);
    const existingCollections = await db
      .listCollections({ name: "accounts" })
      .toArray();
    if (existingCollections.length === 0) {
      await db.createCollection("accounts");
    }
    initialized = true;
  }
  return client.db(mongoDbName).collection<Account>("accounts");
};

app.post(
  "/accounts",
  validateBody(accountPayloadSchema),
  async (req: Request, res: Response) => {
    const payload = req.body as AccountPayload;

    const now = new Date();
    const accountToInsert = {
      ...payload,
      createdAt: now,
      updatedAt: now,
    };

    const collection = await getAccountsCollection();
    const insertResult = await collection.insertOne(accountToInsert);
    const inserted = await collection.findOne({ _id: insertResult.insertedId });

    if (!inserted) {
      return res
        .status(500)
        .json({ message: "Failed to fetch newly created account" });
    }

    return res.status(201).json(accountSchema.parse(inserted));
  }
);

app.put(
  "/accounts/:id",
  validateBody(accountPayloadSchema),
  async (req: Request<{ id: string }>, res: Response) => {
    const { id } = req.params;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ errors: ["Invalid account id"] });
    }

    const payload = req.body as AccountPayload;
    const updatedAt = new Date();

    const collection = await getAccountsCollection();
    const updatedAccount = await collection.findOneAndUpdate(
      { _id: new ObjectId(id) },
      {
        $set: {
          name: payload.name,
          scope: payload.scope,
          updatedAt,
        },
      },
      { returnDocument: "after" }
    );

    if (!updatedAccount) {
      return res.status(404).json({ message: "Account not found" });
    }

    return res.json(accountSchema.parse(updatedAccount));
  }
);

app.get("/accounts/stats", async (_req: Request, res: Response) => {
  const collection = await getAccountsCollection();
  const grouped = await collection
    .aggregate<{ _id: Account["scope"]; count: number }>([
      { $group: { _id: "$scope", count: { $sum: 1 } } },
    ])
    .toArray();

  const stats = {
    accounts: 0,
    prospects: 0,
    children: 0,
  };

  grouped.forEach((row) => {
    if (row._id === "account") stats.accounts = row.count;
    if (row._id === "prospect") stats.prospects = row.count;
    if (row._id === "child") stats.children = row.count;
  });

  return res.json(stats);
});

const port = process.env.PORT ?? 3000;

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
