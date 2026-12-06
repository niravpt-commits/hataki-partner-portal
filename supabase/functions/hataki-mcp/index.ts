const base = "https://desaxhmaarytrzuuwjgt.supabase.co";
const issuer = base + "/auth/v1";
const resource = base + "/functions/v1/hataki-mcp";
const metadata = resource + "/.well-known/oauth-protected-resource";
const clientId = "6c583d07-b224-44dd-865d-b3fea5df7cc4";
const apiKey = "sb_publishable_r_fuuzXZuV0zvvU_Zvdplg_e9xivkC9";
const maxFileBytes = 10 * 1024 * 1024;
const maxVideoBytes = 40 * 1024 * 1024;

type RecordData = Record<string, unknown>;
type User = { id: string };
type Quote = { id: string; cad_path: string | null; pdf_path: string | null; updated_at: string };
type Snapshot = { data: RecordData; revision: number };
class ToolError extends Error {}

const json = (body: unknown, status = 200, extra: HeadersInit = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...extra } });
const security = [{ type: "oauth2", scopes: ["openid"] }];
const identifier = { type: "string", maxLength: 96, pattern: "^[A-Za-z0-9][A-Za-z0-9._-]*$" };
const stringInput = { type: "string", minLength: 1, maxLength: 240 };
const money = { type: "number", minimum: 0, maximum: 100000000, multipleOf: 0.01 };
const limit = { type: "integer", minimum: 1, maximum: 50 };
const file = {
  type: "object",
  properties: {
    download_url: { type: "string", format: "uri" },
    file_id: { type: "string" },
    mime_type: { type: "string" },
    file_name: { type: "string" },
  },
  required: ["download_url", "file_id"],
  additionalProperties: false,
};

function tool(name: string, description: string, properties: object, required: string[], readOnly: boolean, upload = false, replaces = false) {
  return {
    name, description, inputSchema: { type: "object", properties, required, additionalProperties: false },
    securitySchemes: security,
    annotations: { readOnlyHint: readOnly, destructiveHint: upload || replaces, idempotentHint: !upload, openWorldHint: false },
    _meta: { securitySchemes: security, ...(upload ? { "openai/fileParams": ["file"] } : {}) },
  };
}

const tools = [
  tool("upload_product_video", "Upload a supplied MP4 up to 40 MiB to the shared private Video Gallery. Use a unique video ID.", {
    id: identifier, title: stringInput, description: { type: "string", minLength: 1, maxLength: 2000 }, file,
  }, ["id", "title", "description", "file"], false, true),
  tool("list_product_videos", "List product videos in the shared private Video Gallery.", {
    id: identifier, limit,
  }, [], true),
  tool("attach_purchase_invoice", "Attach a supplied PDF, PNG or JPEG to an existing supplier purchase. Match the purchase reference and supplier exactly.", {
    ref: identifier, supplier: stringInput, file, replace: { type: "boolean" },
  }, ["ref", "supplier", "file"], false, true),
  tool("record_purchase_and_profit","Record supplier purchase and internal profit against an existing sales invoice, optionally attach supplier PDF or screenshot. USD only. Does not change customer-facing total.", {number:identifier,ref:identifier,supplier:stringInput,date:{type:"string",format:"date"},sku:stringInput,description:stringInput,subtotal:money,shipping:money,duty:money,partners:{type:"integer",minimum:1,maximum:20},file}, ["number","ref","supplier","date","sku","description","subtotal","shipping","duty","partners"],false,true),
  tool("list_quotations", "List recent Hataki quotations or look up a quotation by ID. Prices are USD.", { id: identifier, limit }, [], true),
  tool("create_quotation", "Create a shared Hataki quotation using a unique quotation ID. A repeat with identical details is safe. Price is USD.", {
    id: identifier, client_name: stringInput, design_code: stringInput, ring_size: stringInput,
    metal: stringInput, selling_price: money, diamond_details: { type: "object" },
  }, ["id", "client_name", "design_code"], false),
  tool("update_quotation_price", "Update the USD selling price on an existing quotation. Supply its current price, or null if pending.", {
    id: identifier, selling_price: money, expected_price: { anyOf: [money, { type: "null" }] },
  }, ["id", "selling_price", "expected_price"], false, false, true),
  tool("attach_quotation_file", "Attach a supplied CAD image (PNG or JPEG) or quotation PDF to an existing quotation. Replacing an attachment requires replace=true.", {
    id: identifier, kind: { type: "string", enum: ["cad", "pdf"] }, file, replace: { type: "boolean" },
  }, ["id", "kind", "file"], false, true),
  tool("list_invoices", "List customer-facing Hataki sales invoice details or look up an invoice by number.", { number: identifier, limit }, [], true),
  tool("create_sales_invoice", "Save a USD sales invoice to the shared records used by the Android app and partner portal. The existing apps can print the invoice. Supply a unique invoice number and confirmed sale total.", {
    number: identifier, date: { type: "string", format: "date" }, customer: stringInput, email: stringInput,
    sku: stringInput, description: stringInput, total: money, received: money,
    quotation_id: identifier,
  }, ["number", "date", "customer", "description", "total"], false),
];

function record(value: unknown): RecordData {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ToolError("Expected an object.");
  return value as RecordData;
}

function inputText(value: unknown, label: string, maxLength = 240) {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) throw new ToolError("Invalid " + label + ".");
  return value.trim();
}

function id(value: unknown) {
  const result = inputText(value, "record ID");
  if (result.length > 96 || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(result)) throw new ToolError("Invalid record ID.");
  return result;
}

function amount(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 100000000 ||
      Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) throw new ToolError("Enter a valid USD amount with up to two decimal places.");
  return Math.round(value * 100) / 100;
}

function count(value: unknown) {
  if (value === undefined) return 20;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 50) throw new ToolError("Limit must be between 1 and 50.");
  return value;
}

function claims(token: string) {
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  try {
    return record(JSON.parse(atob(parts[1].replaceAll("-", "+").replaceAll("_", "/"))));
  } catch {
    return null;
  }
}

class Backend {
  constructor(private token: string) {}

  async request(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    headers.set("apikey", apiKey);
    headers.set("Authorization", "Bearer " + this.token);
    return await fetch(base + path, { ...init, headers, redirect: "error", signal: AbortSignal.timeout(45000) });
  }

  async rows<T>(table: string, params: Record<string, string>, method = "GET", body?: unknown, prefer = "return=representation"): Promise<T[]> {
    const response = await this.request("/rest/v1/" + table + "?" + new URLSearchParams(params), {
      method, ...(body === undefined ? {} : {
        body: JSON.stringify(body), headers: { "Content-Type": "application/json", Prefer: prefer },
      }),
    });
    if (!response.ok) {
      console.error("Hataki data request failed", table, method, response.status);
      throw new ToolError("Supabase could not complete the business record request.");
    }
    return await response.json();
  }
}

async function authenticate(request: Request) {
  const token = /^Bearer ([^ ]+)$/i.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!token || token.length > 8192) return null;
  // These checks screen the token. Supabase Auth verifies its signature and user before any claim is trusted.
  const payload = claims(token);
  if (!payload || payload.iss !== issuer || payload.role !== "authenticated" || payload.client_id !== clientId ||
      payload.is_anonymous === true || typeof payload.exp !== "number" || payload.exp <= Date.now() / 1000 ||
      ![payload.aud].flat().some(aud => aud === "authenticated" || aud === resource) ||
      (payload.resource !== undefined && payload.resource !== resource)) return null;
  const db = new Backend(token);
  const response = await db.request("/auth/v1/user");
  if (!response.ok) return null;
  const user: User = await response.json();
  return user.id && user.id === payload.sub ? { db, user } : null;
}

async function businessFor(db: Backend, user: User) {
  const memberships = await db.rows<{ business_id: string }>("hataki_memberships", {
    select: "business_id", user_id: "eq." + user.id, limit: "2",
  });
  if (memberships.length !== 1) throw new ToolError("This account must have exactly one Hataki business membership.");
  return memberships[0].business_id;
}

const exposedQuote = "id,client_name,design_code,ring_size,metal,diamond_details,selling_price,cad_path,pdf_path,created_at,updated_at";
function quoteResult(row: RecordData) {
  const { cad_path, pdf_path, ...details } = row;
  return { ...details, cad_attached: Boolean(cad_path), pdf_attached: Boolean(pdf_path) };
}

async function quotations(db: Backend, business: string, args: RecordData) {
  const rows = await db.rows<RecordData>("hataki_quotations", {
    select: exposedQuote, business_id: "eq." + business, order: "created_at.desc,id.asc",
    limit: String(count(args.limit)), ...(args.id === undefined ? {} : { id: "eq." + id(args.id) }),
  });
  return { quotations: rows.map(quoteResult) };
}

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const first = Object.entries(a);
  const second = b as RecordData;
  return first.length === Object.keys(second).length &&
    first.every(([key, value]) => Object.hasOwn(second, key) && equal(value, second[key]));
}

async function createQuotation(db: Backend, business: string, args: RecordData) {
  const details = args.diamond_details === undefined ? {} : record(args.diamond_details);
  if (JSON.stringify(details).length > 16000) throw new ToolError("Diamond details are too long.");
  const input = {
    id: id(args.id), client_name: inputText(args.client_name, "customer"), design_code: inputText(args.design_code, "design code"),
    ring_size: args.ring_size === undefined ? null : inputText(args.ring_size, "ring size"),
    metal: args.metal === undefined ? null : inputText(args.metal, "metal"),
    selling_price: args.selling_price === undefined ? null : amount(args.selling_price),
    diamond_details: details,
  };
  const rows = await db.rows<RecordData>("hataki_quotations", { select: exposedQuote, on_conflict: "id" },
    "POST", { ...input, business_id: business }, "resolution=ignore-duplicates,return=representation");
  if (rows.length) return { created: true, quotation: quoteResult(rows[0]) };
  const { quotations: matches } = await quotations(db, business, { id: input.id, limit: 1 });
  if (matches.length && Object.entries(input).every(([key, value]) => equal(value, (matches[0] as RecordData)[key]))) {
    return { created: false, quotation: matches[0] };
  }
  throw new ToolError("That quotation ID already exists. Choose an unused ID.");
}

async function updateQuotationPrice(db: Backend, business: string, args: RecordData) {
  const quoteId = id(args.id);
  const price = amount(args.selling_price);
  const expected = args.expected_price === null ? null : amount(args.expected_price);
  const updated = await db.rows<RecordData>("hataki_quotations", {
    business_id: "eq." + business, id: "eq." + quoteId, select: exposedQuote,
    selling_price: expected === null ? "is.null" : "eq." + expected,
  }, "PATCH", { selling_price: price, updated_at: new Date().toISOString() });
  if (updated.length) return { quotation: quoteResult(updated[0]) };
  const { quotations: current } = await quotations(db, business, { id: quoteId, limit: 1 });
  if (current[0]?.selling_price === price) return { quotation: current[0] };
  throw new ToolError("Quotation unavailable or price changed. Refresh the quotation before retrying.");
}

function downloadSource(value: unknown) {
  let url: URL;
  try {
    url = new URL(inputText(value, "file URL", 8192));
  } catch {
    throw new ToolError("Pass an attached ChatGPT file.");
  }
  const host = url.hostname;
  if (url.protocol !== "https:" || url.port || url.username || url.password || url.hash ||
      !(host.endsWith(".oaiusercontent.com") ||
        /^(?:oaisdmntpr|oaisdsorpr)[a-z0-9]*\.blob\.core\.windows\.net$/.test(host) ||
        /^oaisdmntpr[a-z0-9-]*\.s3(?:[.-][a-z0-9-]+)?\.amazonaws\.com$/.test(host))) {
    throw new ToolError("Use a file supplied by ChatGPT.");
  }
  return url;
}

async function downloadAttachment(input: unknown, maximum = maxFileBytes) {
  const source = record(input);
  inputText(source.file_id, "file ID");
  const response = await fetch(downloadSource(source.download_url), {
    redirect: "error", signal: AbortSignal.timeout(45000),
  }).catch(() => { throw new ToolError("The file could not be downloaded. Attach it again and retry."); });
  if (!response.ok || !response.body) throw new ToolError("The attachment is unavailable. Attach it again and retry.");
  const chunks: Uint8Array[] = [];
  const reader = response.body.getReader();
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maximum) {
        await reader.cancel();
        throw new ToolError("The attachment exceeds " + maximum / 1048576 + " MiB.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function formatOf(bytes: Uint8Array, kind: string) {
  const startsWith = (signature: number[]) => signature.every((b, i) => bytes[i] === b);
  if (kind === "pdf" && startsWith([37, 80, 68, 70, 45])) return { ext: "pdf", mime: "application/pdf" };
  if (kind === "cad" && startsWith([137, 80, 78, 71, 13, 10, 26, 10])) return { ext: "png", mime: "image/png" };
  if (kind === "cad" && startsWith([255, 216, 255])) return { ext: "jpg", mime: "image/jpeg" };
  throw new ToolError(kind === "pdf" ? "Attach a PDF document." : "Attach a PNG or JPEG CAD image.");
}

async function attachQuotationFile(db: Backend, business: string, args: RecordData) {
  const kind = args.kind;
  if (kind !== "cad" && kind !== "pdf") throw new ToolError("Choose CAD or PDF.");
  if (args.replace !== undefined && typeof args.replace !== "boolean") throw new ToolError("Replace must be true or false.");
  const field = kind === "cad" ? "cad_path" : "pdf_path";
  const bucket = kind === "cad" ? "hataki-cad" : "hataki-quotes";
  const filters = { id: "eq." + id(args.id), business_id: "eq." + business };
  const [quote] = await db.rows<Quote>("hataki_quotations", { ...filters, select: "id,cad_path,pdf_path,updated_at" });
  if (!quote) throw new ToolError("Quotation was not found.");
  const bytes = await downloadAttachment(args.file);
  const { ext, mime } = formatOf(bytes, kind);
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    byte => byte.toString(16).padStart(2, "0")).join("");
  const path = [business, quote.id, digest + "." + ext].join("/");
  if (quote[field] === path) return { id: quote.id, kind, attached: true };
  if (quote[field] && args.replace !== true) throw new ToolError("An attachment already exists. Confirm replacement before retrying.");

  const object = "/storage/v1/object/" + bucket + "/" + path;
  const uploaded = await db.request(object, { method: "POST", body: bytes, headers: { "Content-Type": mime, "x-upsert": "false" } });
  if (!uploaded.ok) {
    // A retry can find the same immutable object after an earlier upload succeeded.
    const previous = await db.request("/storage/v1/object/authenticated/" + bucket + "/" + path, { method: "HEAD" });
    if (!previous.ok) throw new ToolError("Supabase could not store the attachment.");
  }
  const changed = await db.rows<Quote>("hataki_quotations", {
    ...filters, [field]: quote[field] === null ? "is.null" : "eq." + quote[field], select: "id",
  }, "PATCH", { [field]: path, updated_at: new Date().toISOString() });
  if (!changed.length) throw new ToolError("The quotation attachment changed while uploading. Refresh the quotation before retrying.");
  return { id: quote.id, kind, attached: true };
}

const invoiceFields = [
  "no", "date", "customer", "email", "sku", "desc", "purity", "metalColour", "length", "totalDiamondCt",
  "stoneWeightCt", "diamondColour", "diamondClarity", "type", "currency", "subtotal", "tax", "discount", "total",
  "received", "balance", "quotationId",
];

function invoiceResult(invoice: RecordData) {
  return Object.fromEntries(invoiceFields.filter(key => Object.hasOwn(invoice, key)).map(key => [key, invoice[key]]));
}

async function snapshot(db: Backend, business: string) {
  const [state] = await db.rows<Snapshot>("hataki_shared_snapshots", {
    business_id: "eq." + business, select: "data,revision",
  });
  if (!state || !Array.isArray(state.data?.invoices)) throw new ToolError("Sync the existing Hataki Manager records before using invoices.");
  return { ...state, invoices: state.data.invoices as RecordData[] };
}

async function invoices(db: Backend, business: string, args: RecordData) {
  const no = args.number === undefined ? null : id(args.number);
  const maximum = count(args.limit);
  const state = await snapshot(db, business);
  const items = state.invoices.filter(item => item && (!no || String(item.no).toLowerCase() === no.toLowerCase()))
    .sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
  return { invoices: items.slice(0, maximum).map(invoiceResult) };
}

async function createInvoice(db: Backend, business: string, user: User, args: RecordData) {
  const no = id(args.number);
  const date = inputText(args.date, "invoice date");
  const parsed = new Date(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== date) {
    throw new ToolError("Use a valid invoice date in YYYY-MM-DD format.");
  }
  const total = amount(args.total);
  const received = args.received === undefined ? 0 : amount(args.received);
  if (received > total) throw new ToolError("Payment received cannot exceed the invoice total.");
  const quotationId = args.quotation_id === undefined ? null : id(args.quotation_id);
  const [quote] = quotationId ? (await quotations(db, business, { id: quotationId, limit: 1 })).quotations : [];
  if (quotationId && !quote) throw new ToolError("Linked quotation was not found.");

  const invoice = {
    id: crypto.randomUUID(), no, date, customer: inputText(args.customer, "customer"), customerId: "",
    email: args.email === undefined ? "" : inputText(args.email, "email"),
    sku: args.sku === undefined ? String(quote?.design_code ?? "") : inputText(args.sku, "SKU"),
    desc: inputText(args.description, "description"), type: "Retail", currency: "USD", fx: 1,
    weight: 0, rate: 0, making: 0, stones: 0, wastage: 0, discount: 0, taxRate: 0, tax: 0,
    subtotal: total, total, received, balance: Math.round((total - received) * 100) / 100, usdTotal: total,
    notes: "", source: "hataki-mcp", ...(quotationId ? { quotationId } : {}),
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await snapshot(db, business);
    const existing = state.invoices.find(item => item && String(item.no).toLowerCase() === no.toLowerCase());
    if (existing) {
      const matches = Object.entries(invoiceResult(invoice)).every(([key, value]) => equal(value, existing[key]));
      if (!matches) throw new ToolError("That invoice number already exists. Choose an unused invoice number.");
      return { created: false, invoice: invoiceResult(existing) };
    }
    const updated = await db.rows<{ revision: number }>("hataki_shared_snapshots", {
      business_id: "eq." + business, revision: "eq." + state.revision, select: "revision",
    }, "PATCH", {
      data: { ...state.data, invoices: [...state.invoices, invoice] },
      revision: state.revision + 1,
      modified_by: user.id,
    });
    if (updated.length === 1) return { created: true, invoice: invoiceResult(invoice) };
  }
  throw new ToolError("Shared records changed during this save. Refresh and retry with the same invoice number.");
}

async function uploadObject(db: Backend, bucket: string, prefix: string, bytes: Uint8Array<ArrayBuffer>, format: { ext: string; mime: string }) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  const digest = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
  const path = prefix + "/" + digest + "." + format.ext;
  const response = await db.request("/storage/v1/object/" + bucket + "/" + path, {
    method: "POST", body: bytes, headers: { "Content-Type": format.mime, "x-upsert": "false" },
  });
  if (!response.ok && !(await db.request("/storage/v1/object/authenticated/" + bucket + "/" + path, { method: "HEAD" })).ok) {
    throw new ToolError("Supabase could not store the uploaded file.");
  }
  return path;
}

async function productVideos(db: Backend, business: string, args: RecordData) {
  return await db.rows<RecordData>("hataki_product_videos", {
    business_id: "eq." + business, select: "id,title,description,path,created_at",
    order: "created_at.desc,id.asc", limit: String(count(args.limit)),
    ...(args.id === undefined ? {} : { id: "eq." + id(args.id) }),
  });
}

function videoResult(row: RecordData) {
  const { path, ...details } = row;
  return details;
}

async function uploadProductVideo(db: Backend, business: string, args: RecordData) {
  const videoId = id(args.id);
  const title = inputText(args.title, "title");
  const description = inputText(args.description, "description", 2000);
  const [existing] = await productVideos(db, business, { id: videoId, limit: 1 });
  if (existing && (existing.title !== title || existing.description !== description)) {
    throw new ToolError("That video ID is already in use.");
  }
  const bytes = await downloadAttachment(args.file, maxVideoBytes);
  if (bytes.length < 16 || String.fromCharCode(...bytes.subarray(4, 8)) !== "ftyp") throw new ToolError("Attach an MP4 video.");
  const path = await uploadObject(db, "hataki-videos", business + "/" + videoId, bytes, { ext: "mp4", mime: "video/mp4" });
  const [created] = await db.rows<RecordData>("hataki_product_videos", {
    select: "id,title,description,path,created_at", on_conflict: "business_id,id",
  }, "POST", { id: videoId, business_id: business, title, description, path }, "resolution=ignore-duplicates,return=representation");
  if (created) return { created: true, video: videoResult(created) };
  const [saved] = await productVideos(db, business, { id: videoId, limit: 1 });
  if (saved?.path === path && saved.title === title && saved.description === description) {
    return { created: false, video: videoResult(saved) };
  }
  throw new ToolError("That video ID is already in use.");
}

function purchaseRecords(state: Snapshot) {
  if (!Array.isArray(state.data.purchases)) throw new ToolError("The shared purchase register is unavailable.");
  return state.data.purchases as RecordData[];
}

async function saveSnapshot(db: Backend, business: string, user: User, state: Snapshot, data: RecordData) {
  const updated = await db.rows<{ revision: number }>("hataki_shared_snapshots", {
    business_id: "eq." + business, revision: "eq." + state.revision, select: "revision",
  }, "PATCH", { data, revision: state.revision + 1, modified_by: user.id });
  return updated.length === 1;
}

async function uploadPurchaseDocument(db: Backend, business: string, file: unknown) {
  const bytes = await downloadAttachment(file);
  const pdf = String.fromCharCode(...bytes.subarray(0, 5)) === "%PDF-";
  const bucket = pdf ? "hataki-quotes" : "hataki-cad";
  const path = await uploadObject(db, bucket, business + "/purchases", bytes, formatOf(bytes, pdf ? "pdf" : "cad"));
  return bucket + "/" + path;
}

function matchingPurchase(purchases: RecordData[], ref: string, supplier: string) {
  const matching = purchases.filter(purchase => purchase?.ref === ref && purchase.supplier === supplier);
  if (matching.length > 1) throw new ToolError("More than one purchase matches that supplier and reference.");
  return matching[0];
}

async function attachPurchaseInvoice(db: Backend, business: string, user: User, args: RecordData) {
  const ref = id(args.ref);
  const supplier = inputText(args.supplier, "supplier");
  const initial = matchingPurchase(purchaseRecords(await snapshot(db, business)), ref, supplier);
  if (!initial) throw new ToolError("Purchase not found.");
  if (args.replace !== undefined && typeof args.replace !== "boolean") throw new ToolError("Replace must be true or false.");
  const attachmentPath = await uploadPurchaseDocument(db, business, args.file);
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await snapshot(db, business);
    const purchases = purchaseRecords(state);
    const purchase = matchingPurchase(purchases, ref, supplier);
    if (!purchase) throw new ToolError("Purchase not found.");
    if (purchase.attachmentPath === attachmentPath) return { ref, attached: true };
    if (purchase.attachmentPath && (args.replace !== true || initial.attachmentPath !== purchase.attachmentPath)) {
      throw new ToolError("An attachment already exists or changed. Confirm the current attachment before replacing it.");
    }
    const next = purchases.map(item => item === purchase ? { ...item, attachmentPath } : item);
    if (await saveSnapshot(db, business, user, state, { ...state.data, purchases: next })) return { ref, attached: true };
  }
  throw new ToolError("Shared records changed during the save. Retry.");
}

async function recordPurchase(db: Backend, business: string, user: User, args: RecordData) {
  const no = id(args.number);
  const ref = id(args.ref);
  const supplier = inputText(args.supplier, "supplier");
  const date = inputText(args.date, "date");
  const sku = inputText(args.sku, "SKU");
  const item = inputText(args.description, "description");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
      new Date(date).toISOString().slice(0, 10) !== date) throw new ToolError("Invalid purchase date.");
  const subtotal = amount(args.subtotal);
  const shipping = amount(args.shipping);
  const duty = amount(args.duty);
  const partners = args.partners;
  if (typeof partners !== "number" || !Number.isInteger(partners) || partners < 1 || partners > 20) {
    throw new ToolError("Partner count must be between 1 and 20.");
  }
  const costCents = Math.round(subtotal * 100) + Math.round(shipping * 100) + Math.round(duty * 100);
  const cost = costCents / 100;
  const purchaseId = crypto.randomUUID();

  function plan(state: Awaited<ReturnType<typeof snapshot>>, attachmentPath?: string) {
    const invoice = state.invoices.find(row => row?.no === no);
    if (!invoice || invoice.currency !== "USD") throw new ToolError("USD sales invoice not found.");
    const purchases = purchaseRecords(state);
    const existing = matchingPurchase(purchases, ref, supplier);
    if (existing && (existing.sku !== sku || existing.currency !== "USD" || Number(existing.cost) !== cost)) {
      throw new ToolError("Purchase reference already exists with different details.");
    }
    if ((existing?.linkedSalesInvoice && existing.linkedSalesInvoice !== no) ||
        (invoice.internalPurchaseId && invoice.internalPurchaseId !== existing?.id) ||
        (invoice.internalCost != null && Number(invoice.internalCost) !== cost)) {
      throw new ToolError("Existing purchase or internal cost differs. Review the invoice before retrying.");
    }
    if (attachmentPath && existing?.attachmentPath && existing.attachmentPath !== attachmentPath) {
      throw new ToolError("Use attach_purchase_invoice to replace the existing purchase document.");
    }

    const profitCents = Math.round(amount(Number(invoice.total)) * 100) - costCents;
    const baseShare = Math.trunc(profitCents / partners);
    const remainder = profitCents - baseShare * partners;
    const partnerShares = Array.from({ length: partners }, (_, position) =>
      (baseShare + (position < Math.abs(remainder) ? Math.sign(remainder) : 0)) / 100);
    const purchase = {
      ...(existing ?? { id: purchaseId, ref, supplier, date, sku, item, qty: 1, currency: "USD",
        subtotal, shipping, other: duty, cost, status: "Unconfirmed", source: "Supplier invoice" }),
      linkedSalesInvoice: no, ...(attachmentPath ? { attachmentPath } : {}),
    };
    const internal = {
      internalPurchaseId: purchase.id, internalCost: cost, internalSupplierInvoice: subtotal, internalShipping: shipping,
      internalDuty: duty, internalProfit: profitCents / 100, profitSplitCount: partners,
      profitPerPerson: partnerShares[0], profitPartnerShares: partnerShares,
    };
    const nextInvoices = state.invoices.map(row => row === invoice ? { ...row, ...internal } : row);
    const nextPurchases = existing ? purchases.map(row => row === existing ? purchase : row) : [...purchases, purchase];
    return {
      data: { ...state.data, invoices: nextInvoices, purchases: nextPurchases },
      result: { number: no, ref, cost, profit: internal.internalProfit, profitPerPerson: partnerShares[0], partnerShares, attachmentStored: Boolean(purchase.attachmentPath) },
    };
  }

  plan(await snapshot(db, business));
  const attachmentPath = args.file === undefined ? undefined : await uploadPurchaseDocument(db, business, args.file);
  for (let attempt = 0; attempt < 3; attempt++) {
    const state = await snapshot(db, business);
    const { data, result } = plan(state, attachmentPath);
    if (equal(state.data, data) || await saveSnapshot(db, business, user, state, data)) return result;
  }
  throw new ToolError("Shared records changed during the save. Retry.");
}

async function execute(name: string, args: RecordData, db: Backend, user: User) {
  const business = await businessFor(db, user);
  switch (name) {
    case "upload_product_video": return await uploadProductVideo(db, business, args);
    case "list_product_videos": return { videos: (await productVideos(db, business, args)).map(videoResult) };
    case "attach_purchase_invoice": return await attachPurchaseInvoice(db, business, user, args);
    case "record_purchase_and_profit": return await recordPurchase(db,business,user,args);
    case "list_quotations": return await quotations(db, business, args);
    case "create_quotation": return await createQuotation(db, business, args);
    case "update_quotation_price": return await updateQuotationPrice(db, business, args);
    case "attach_quotation_file": return await attachQuotationFile(db, business, args);
    case "list_invoices": return await invoices(db, business, args);
    case "create_sales_invoice": return await createInvoice(db, business, user, args);
    default: throw new ToolError("Unknown tool.");
  }
}

const versions = ["2025-03-26", "2025-06-18", "2025-11-25"];

Deno.serve(async request => {
  const path = new URL(request.url).pathname;
  if (request.method === "GET" && path.endsWith("/.well-known/oauth-protected-resource")) {
    return json({ resource, authorization_servers: [issuer], scopes_supported: ["openid"], bearer_methods_supported: ["header"] });
  }
  if (request.method === "GET" && path.endsWith("/health")) return json({ status: "online", mode: "oauth", version: "1.2.0" });
  let session;
  try {
    session = await authenticate(request);
  } catch {
    return json({ error: "OAuth verification temporarily unavailable" }, 503);
  }
  if (!session) {
    return json({ error: "Hataki OAuth authorization required" }, 401, {
      "WWW-Authenticate": 'Bearer resource_metadata="' + metadata + '", scope="openid"',
    });
  }
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });

  let message: RecordData;
  try {
    const body = await request.text();
    if (body.length > 65536) return json({ error: "MCP request too large" }, 413);
    message = record(JSON.parse(body));
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Invalid JSON-RPC message" } }, 400);
  }

  const reply = (result: unknown) => json({ jsonrpc: "2.0", id: message.id ?? null, result });
  const error = (code: number, messageText: string) =>
    json({ jsonrpc: "2.0", id: message.id ?? null, error: { code, message: messageText } });
  if (message.jsonrpc !== "2.0" || typeof message.method !== "string") return error(-32600, "Invalid request");
  if (!Object.hasOwn(message, "id")) return new Response(null, { status: 202 });

  const params = (message.params ?? {}) as RecordData;
  switch (message.method) {
    case "initialize": {
      const requested = String(params.protocolVersion ?? "");
      return reply({
        protocolVersion: versions.includes(requested) ? requested : versions[versions.length - 1],
        capabilities: { tools: {} }, serverInfo: { name: "hataki-mcp", version: "1.2.0" },
      });
    }
    case "ping": return reply({});
    case "tools/list": return reply({ tools });
    case "tools/call": {
      const name = params.name;
      if (typeof name !== "string" || !tools.some(tool => tool.name === name)) return error(-32602, "Unknown tool");
      try {
        const args = record(params.arguments ?? {});
        const result = await execute(name, args, session.db, session.user);
        return reply({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result });
      } catch (thrown) {
        if (!(thrown instanceof ToolError)) console.error("Hataki tool failed", name);
        return reply({
          isError: true,
          content: [{ type: "text", text: thrown instanceof ToolError ? thrown.message : "Hataki could not complete the request." }],
        });
      }
    }
    default: return error(-32601, "Method unavailable");
  }
});
