/**
 * Seeds the LOCAL settlement test database.
 *   node scripts/settlement-test/run.js seed
 * Refuses to run against anything but localhost.
 */
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { DateTime } from "luxon";
import { buildDataset, PASSWORD, ZONE } from "./dataset";

const CATEGORY_LABEL: Record<string, string> = { dailyWages: "Daily Wages" };
const label = (c: string) => CATEGORY_LABEL[c] || c.charAt(0).toUpperCase() + c.slice(1);

export async function seed(uri: string) {
  if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(uri)) throw new Error(`Refusing to seed non-local DB: ${uri}`);
  await mongoose.connect(uri);
  const db = mongoose.connection.db!;
  for (const c of ["users", "officeexpenses", "travelexpenses", "topayexpenses", "datawithdates"]) {
    await db.collection(c).deleteMany({});
  }

  const { users, txns, expenses } = buildDataset();
  const hash = await bcrypt.hash(PASSWORD, 10);
  const ids = new Map<string, mongoose.Types.ObjectId>();
  const docs: any[] = users.map((u) => {
    const _id = new mongoose.Types.ObjectId();
    ids.set(u.key, _id);
    return { _id, name: u.name, email: u.email, password: hash, role: u.role, phone: u.phone, type: u.type, credit: [], debit: [], expense: [], createdAt: new Date(), updatedAt: new Date() };
  });
  const byKey = new Map(users.map((u, i) => [u.key, docs[i]]));
  const at = (day: string, h = 11) => DateTime.fromISO(day, { zone: ZONE }).set({ hour: h }).toJSDate();

  const push = (doc: any, kind: "credit" | "debit", party: string, phone: number, detail: any) => {
    let entry = doc[kind].find((e: any) => e.phone === String(phone));
    if (!entry) {
      entry = { _id: new mongoose.Types.ObjectId(), name: party, phone: String(phone), transactionDetails: [], createdAt: new Date(), updatedAt: new Date() };
      doc[kind].push(entry);
    }
    entry.transactionDetails.push({ _id: new mongoose.Types.ObjectId(), transactionId: new mongoose.Types.ObjectId().toString(), tallyEntry: "Not Synced", ...detail });
  };

  for (const t of txns) {
    const doc = byKey.get(t.user)!;
    push(doc, t.kind, t.party, t.partyPhone, { money: t.amount, reason: t.reason, remarks: t.remarks, imageUrl: t.attachments, createdAt: at(t.day), updatedAt: at(t.day) });
  }

  const coll: Record<string, string> = { office: "officeexpenses", travel: "travelexpenses", toPay: "topayexpenses" };
  const expenseDocs = new Map<string, any>();
  for (const e of expenses) {
    const userDoc = byKey.get(e.user)!;
    const k = `${e.source}|${e.user}|${e.day}`;
    if (!expenseDocs.has(k)) {
      expenseDocs.set(k, { _id: new mongoose.Types.ObjectId(), date: e.day, createdBy: ids.get(e.user), createdAt: at(e.day, 9), updatedAt: at(e.day, 9) });
    }
    const doc = expenseDocs.get(k);
    (doc[e.category] ||= []).push({
      _id: new mongoose.Types.ObjectId(), siteName: e.site, location: { lat: 28.6, lng: 77.3 }, amount: e.amount,
      description: e.description, remarks: e.remarks, status: e.status, tallyEntry: "Not Synced",
      locationFiles: e.attachments.slice(0, 1), paymentFiles: e.attachments.slice(1, 2), invoiceFiles: e.attachments.slice(2),
      createdAt: at(e.day, 12), updatedAt: at(e.day, 12),
    });
    // The app books an automatic debit for every expense.
    push(userDoc, "debit", userDoc.name, userDoc.phone, { money: e.amount, reason: `${label(e.category)} Expense`, imageUrl: [], createdAt: at(e.day, 12), updatedAt: at(e.day, 12) });
  }

  await db.collection("users").insertMany(docs);
  for (const [k, doc] of expenseDocs) await db.collection(coll[k.split("|")[0]]).insertOne(doc);
  console.log(`Seeded ${users.length} users, ${txns.length} credit/debit, ${expenses.length} expenses (${expenseDocs.size} expense docs).`);
  await mongoose.disconnect();
}
