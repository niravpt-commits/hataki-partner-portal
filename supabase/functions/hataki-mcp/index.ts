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

const specFields = {purity:stringInput,metalColour:stringInput,length:stringInput,diamondColour:stringInput,diamondClarity:stringInput,totalDiamondCt:{type:"number",minimum:0,maximum:100000},stoneWeightCt:{type:"number",minimum:0,maximum:100000},notes:{type:"string",minLength:1,maxLength:2000}};
const tools = [
 tool("manage_business","Stable authenticated Hataki manager: dashboard, customers, inventory, purchases, payments, quotations and product media. Call business_capabilities to discover allowed actions.",{action:{type:"string",minLength:1,maxLength:80},data:{type:"object"},file},["action"],false,true,true),
 tool("business_capabilities","List the supported management operations and required fields without changing business data.",{},[],true),

 tool("sync_sold_inventory","Create or update a sold inventory record from an existing sales invoice. Preserves unrelated stock and refuses ambiguous or multi-quantity stock.",{number:identifier},["number"],false,false,true),
 tool("list_inventory","List shared inventory by SKU or list recent records.",{sku:stringInput,limit},[],true),
 tool("update_sales_invoice","Correct existing invoice jewellery specifications and description without changing financial totals or purchase links.",{number:identifier,customer:stringInput,description:stringInput, ...specFields},["number","customer"],false,false,true),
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
    sku: stringInput, description: stringInput, total: money, received: money, ...specFields,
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
  "notes", "stoneWeightCt", "diamondColour", "diamondClarity", "type", "currency", "subtotal", "tax", "discount", "total",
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
    notes: "", ...invoiceSpecs(args), source: "hataki-mcp", ...(quotationId ? { quotationId } : {}),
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
      data: soldStockData({ ...state.data, invoices: [...state.invoices, invoice] },invoice),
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
      data: soldStockData({ ...state.data, invoices: nextInvoices, purchases: nextPurchases },{...invoice,...internal}),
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

function invoiceSpecs(args:RecordData) {
 const patch:RecordData={};
 for(const key of Object.keys(specFields)){
  const v=args[key]; if(v===undefined) continue;
  if(key==="totalDiamondCt"||key==="stoneWeightCt"){if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>100000)throw new ToolError("Invalid diamond weight.");patch[key]=v;}
  else patch[key]=inputText(v,key,key==="notes"?2000:240);
 }
 return patch;
}
function soldStockData(data:RecordData,inv:RecordData):RecordData {
 if(!Array.isArray(data.stock))throw new ToolError("Inventory unavailable.");
 const sku=inputText(inv.sku,"invoice SKU");
 const stock=data.stock as RecordData[], matches=stock.filter(x=>x.sku===sku);
 if(matches.length>1)throw new ToolError("Several inventory items use this SKU; reconcile them before recording the sale.");
 const old=matches[0];
 if(old && ((old.saleInvoice && old.saleInvoice!==inv.no) || Number(old.qty)>1))throw new ToolError("Inventory item requires reconciliation before sale.");
 const next:RecordData={...(old??{id:crypto.randomUUID(),category:"Diamond",weight:0}),
  sku,name:String(inv.desc),qty:0,status:"Sold",customer:inv.customer,soldTo:inv.customer,
  soldDate:inv.date,saleInvoice:inv.no,retail:inv.total,
  ...(typeof inv.internalCost==="number"?{wholesale:inv.internalCost,internalCost:inv.internalCost}:{}),
  ...(typeof inv.internalPurchaseId==="string"?{internalPurchaseId:inv.internalPurchaseId}:{})};
 for(const key of ["purity","metalColour","length","diamondColour","diamondClarity","stoneWeightCt","totalDiamondCt"]){
  if(inv[key]!==undefined)next[key]=inv[key];
 }
 return {...data,stock:old?stock.map(x=>x===old?next:x):[...stock,next]};
}
async function updateInvoice(db:Backend,business:string,user:User,args:RecordData){
 const no=id(args.number),customer=inputText(args.customer,"customer"),patch=invoiceSpecs(args);
 if(args.description!==undefined)patch.desc=inputText(args.description,"description");
 if(!Object.keys(patch).length)throw new ToolError("Supply at least one correction.");
 for(let attempt=0;attempt<3;attempt++){
  const state=await snapshot(db,business),matches=state.invoices.filter(x=>x.no===no&&x.customer===customer);
  if(matches.length!==1)throw new ToolError("Invoice not uniquely found.");
  const old=matches[0], next={...old,...patch};
  const newData=soldStockData({...state.data,invoices:state.invoices.map(x=>x===old?next:x)},next);
  if(!equal(state.data,newData)&&!(await saveSnapshot(db,business,user,state,newData)))continue;
  const verified=await snapshot(db,business),saved=verified.invoices.find(x=>x.id===old.id);
  const stock=stockRecords(verified).find(x=>x.sku===saved?.sku&&x.saleInvoice===no);
  if(!saved||!stock||!Object.entries(patch).every(([k,v])=>equal(saved[k],v)))throw new ToolError("Could not verify invoice and inventory correction.");
  let pdf:RecordData={pdfStored:false};try{pdf=await generateSalesPdf(db,business,user,{number:no});}catch(error){console.error("Hataki PDF generation unavailable",no);pdf={pdfStored:false,error:"PDF storage unavailable"};}
  return {invoice:invoiceResult(saved),inventory:{sku:stock.sku,status:stock.status,qty:stock.qty,saleInvoice:stock.saleInvoice},pdf:{stored:pdf.pdfStored===true}};
 }
 throw new ToolError("Shared record changed concurrently. Refresh and retry.");
}
function stockRecords(state:Snapshot){if(!Array.isArray(state.data.stock))throw new ToolError("Inventory unavailable.");return state.data.stock as RecordData[];}
async function syncSoldInventory(db:Backend,business:string,user:User,args:RecordData){
 const no=id(args.number);
 for(let attempt=0;attempt<3;attempt++){
  const state=await snapshot(db,business),matches=state.invoices.filter(x=>x.no===no);
  if(matches.length!==1)throw new ToolError("Invoice not uniquely found.");
  const data=soldStockData(state.data,matches[0]);
  if(!equal(state.data,data)&&!(await saveSnapshot(db,business,user,state,data)))continue;
  const saved=stockRecords(await snapshot(db,business)).find(x=>x.sku===matches[0].sku&&x.saleInvoice===no);
  if(!saved)throw new ToolError("Stock verification failed.");
  return {stock:saved};
 }
 throw new ToolError("Stock changed concurrently. Retry.");
}

const managedActions=["create_quotation","generate_sales_invoice_pdf","get_sales_invoice_pdf","dashboard","list_inventory","save_inventory","sync_sold_inventory","list_customers","save_customer","list_purchases","save_purchase","edit_purchase","record_payment","update_quotation","list_quotations","list_invoices","update_sales_invoice","create_sales_invoice","attach_purchase_invoice","attach_quotation_file","upload_product_video","replace_product_video","upload_product_photo","list_product_videos"];
function managedMoney(value:unknown,label:string){try{return amount(value);}catch{throw new ToolError("Invalid "+label+".");}}
function managedDate(value:unknown,label:string){
 const date=inputText(value,label),time=Date.parse(date);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date)throw new ToolError("Invalid "+label+".");
 return date;
}
function managedCustomerRecords(data:RecordData){if(!Array.isArray(data.customers))throw new ToolError("Customer register unavailable.");return data.customers as RecordData[];}
async function writeManaged(db:Backend,business:string,user:User,transform:(state:Awaited<ReturnType<typeof snapshot>>)=>{data:RecordData,result:RecordData}){
 for(let attempt=0;attempt<3;attempt++){
  const state=await snapshot(db,business),planned=transform(state);
  if(equal(state.data,planned.data))return {...planned.result,updated:false};
  if(await saveSnapshot(db,business,user,state,planned.data))return {...planned.result,updated:true};
 }
 throw new ToolError("Shared records changed. Refresh and retry.");
}

function pdfSalesBytes(invoice:RecordData):Uint8Array<ArrayBuffer>{
 const clean=(value:unknown)=>String(value??"").normalize("NFKD").replace(/[^\x20-\x7e\n]/g," ").replace(/\r/g,"");
 const lineWrap=(value:unknown):string[]=>{
  const result:string[]=[];
  for(const paragraph of clean(value).split("\n")){
   let remainder=paragraph.trim();
   if(!remainder){result.push("");continue;}
   while(remainder.length>88){
    let cut=remainder.lastIndexOf(" ",88);if(cut<30)cut=88;
    result.push(remainder.slice(0,cut).trim());remainder=remainder.slice(cut).trim();
   }
   if(remainder)result.push(remainder);
  }
  return result;
 };
 const currency=String(invoice.currency||"USD"),amountText=(v:unknown)=>currency+" "+Number(v||0).toFixed(2);
 const rows=[
  "HATAKI JEWELLERY","SALES INVOICE","",
  "Invoice: "+clean(invoice.no),"Date: "+clean(invoice.date),
  "Bill to: "+clean(invoice.customer),
  ...(invoice.email?["Email: "+clean(invoice.email)]:[]),
  "","Item: "+clean(invoice.desc),
  "Design / SKU: "+clean(invoice.sku),
  ...(invoice.notes?["","NOTES",...lineWrap(invoice.notes)]:[
    "","JEWELLERY SPECIFICATIONS",
    "Metal: "+clean(invoice.purity)+" "+clean(invoice.metalColour),
    "Chain length: "+clean(invoice.length),
    "Diamond weight: "+clean(invoice.totalDiamondCt)+" ct",
    "Diamond colour: "+clean(invoice.diamondColour),
    "Diamond clarity: "+clean(invoice.diamondClarity)
  ]),
  "","-------------------------------------------------------------",
  "Sale total: "+amountText(invoice.total),
  "Received: "+amountText(invoice.received),
  "Balance: "+amountText(invoice.balance),
  "","Thank you for your business."
 ];
 const perPage=42,pages:string[][]=[];
 for(let i=0;i<rows.length;i+=perPage)pages.push(rows.slice(i,i+perPage));
 const escaped=(s:string)=>s.replace(/\\/g,"\\\\").replace(/\(/g,"\\(").replace(/\)/g,"\\)");
 const objects:string[]=[];
 objects[0]="<< /Type /Catalog /Pages 2 0 R >>";
 objects[1]="<< /Type /Pages /Kids ["+pages.map((_,i)=>(4+i*2)+" 0 R").join(" ")+"] /Count "+pages.length+" >>";
 objects[2]="<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
 for(let i=0;i<pages.length;i++){
  const pg=4+i*2,stream=pg+1;
  objects[pg-1]="<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents "+stream+" 0 R >>";
  const content=pages[i].map((t,j)=>"BT /F1 "+(j<2&&i===0?16:11)+" Tf 46 "+(786-j*17)+" Td ("+escaped(t)+") Tj ET").join("\n")+"\n";
  objects[stream-1]="<< /Length "+new TextEncoder().encode(content).length+" >>\nstream\n"+content+"endstream";
 }
 const encoder=new TextEncoder();let full="%PDF-1.4\n%HATAKI\n";const offsets=[0];
 for(let i=0;i<objects.length;i++){
  offsets.push(encoder.encode(full).length);
  full+=(i+1)+" 0 obj\n"+objects[i]+"\nendobj\n";
 }
 const xref=encoder.encode(full).length;
 full+="xref\n0 "+(objects.length+1)+"\n0000000000 65535 f \n";
 for(const offset of offsets.slice(1))full+=String(offset).padStart(10,"0")+" 00000 n \n";
 full+="trailer\n<< /Size "+(objects.length+1)+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 return encoder.encode(full);
}
async function generateSalesPdf(db:Backend,business:string,user:User,args:RecordData){
 const no=id(args.number),initial=await snapshot(db,business),matches=initial.invoices.filter(x=>x.no===no);
 if(matches.length!==1)throw new ToolError("Sales invoice not uniquely found.");
 const invoice=matches[0], fingerprint=JSON.stringify(invoiceResult(invoice));
 const bytes=pdfSalesBytes(invoice);
 const path=await uploadObject(db,"hataki-quotes",business+"/sales-invoices/"+no,bytes,{ext:"pdf",mime:"application/pdf"});
 for(let attempt=0;attempt<3;attempt++){
  const state=await snapshot(db,business),current=state.invoices.find(x=>x.id===invoice.id);
  if(!current||JSON.stringify(invoiceResult(current))!==fingerprint)throw new ToolError("Invoice changed while generating PDF. Retry.");
  if(current.pdfPath===path)return {number:no,pdfStored:true,path};
  const data={...state.data,invoices:state.invoices.map(x=>x===current?{...x,pdfPath:path}:x)};
  if(await saveSnapshot(db,business,user,state,data))return {number:no,pdfStored:true,path};
 }
 throw new ToolError("PDF generation saved but invoice link changed; retry.");
}
async function getSalesPdf(db:Backend,business:string,args:RecordData){
 const no=id(args.number),state=await snapshot(db,business),invoice=state.invoices.find(x=>x.no===no);
 if(!invoice||typeof invoice.pdfPath!=="string"||!invoice.pdfPath.startsWith(business+"/sales-invoices/"+no+"/"))throw new ToolError("Invoice PDF not generated.");
 const path=invoice.pdfPath;
 const response=await db.request("/storage/v1/object/sign/hataki-quotes/"+path.split("/").map(encodeURIComponent).join("/"),{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expiresIn:900})
 });
 if(!response.ok)throw new ToolError("Could not authorize PDF download.");
 const answer=await response.json();
 if(typeof answer.signedURL!=="string"||!answer.signedURL.startsWith("/object/sign/"))throw new ToolError("Invalid PDF download response.");
 return {number:no,downloadUrl:base+"/storage/v1"+answer.signedURL,expiresInSeconds:900};
}
async function manageBusiness(db:Backend,business:string,user:User,args:RecordData){
 const action=inputText(args.action,"management action",80);
 const info=args.data===undefined?{}:record(args.data);
 const fileArg=args.file;
 const state=await snapshot(db,business);
 if(action==="generate_sales_invoice_pdf")return await generateSalesPdf(db,business,user,info);
 if(action==="get_sales_invoice_pdf")return await getSalesPdf(db,business,info);
 if(action==="dashboard"){
  const inv=state.invoices,purchases=purchaseRecords(state),stock=stockRecords(state),customers=managedCustomerRecords(state.data);
  const sum=(rows:RecordData[],key:string)=>Math.round(rows.reduce((a,x)=>a+Number(x[key]||0),0)*100)/100;
  return {invoices:inv.length,customers:customers.length,purchases:purchases.length,inventory:stock.length,available:stock.filter(x=>x.status==="Available").length,sold:stock.filter(x=>x.status==="Sold").length,sales:sum(inv,"total"),payments:sum(inv,"received"),outstanding:sum(inv,"balance"),recordedProfit:sum(inv,"internalProfit"),purchaseCosts:sum(purchases,"cost"),revision:state.revision};
 }
 if(action==="list_inventory")return {stock:stockRecords(state).filter(x=>info.sku===undefined||x.sku===id(info.sku)).slice(0,count(info.limit))};
 if(action==="list_customers")return {customers:managedCustomerRecords(state.data).filter(x=>info.name===undefined||String(x.name).toLowerCase()===inputText(info.name,"name").toLowerCase()).slice(0,count(info.limit))};
 if(action==="list_purchases")return {purchases:purchaseRecords(state).filter(x=>info.ref===undefined||x.ref===id(info.ref)).slice(0,count(info.limit))};
 if(action==="list_invoices")return await invoices(db,business,{number:info.number,limit:info.limit});
 if(action==="list_quotations")return await quotations(db,business,{id:info.id,limit:info.limit});
 if(action==="create_quotation")return await createQuotation(db,business,info);
 if(action==="sync_sold_inventory")return await syncSoldInventory(db,business,user,{number:info.number});
 if(action==="update_sales_invoice")return await updateInvoice(db,business,user,info);
 if(action==="create_sales_invoice")return await createInvoice(db,business,user,info);
 if(action==="attach_purchase_invoice")return await attachPurchaseInvoice(db,business,user,{...info,file:fileArg});
 if(action==="attach_quotation_file")return await attachQuotationFile(db,business,{...info,file:fileArg});
 if(action==="upload_product_video")return await uploadProductVideo(db,business,{...info,file:fileArg});
 if(action==="list_product_videos")return {videos:(await productVideos(db,business,info)).map(videoResult)};
 if(action==="save_customer"){
  const name=inputText(info.name,"customer name"),fields:RecordData={name};
  for(const k of ["email","phone","address"]){if(info[k]!==undefined)fields[k]=inputText(info[k],k,400);}
  return await writeManaged(db,business,user,state=>{
   const customers=managedCustomerRecords(state.data);
   const found=customers.filter(x=>String(x.name).toLowerCase()===name.toLowerCase());
   if(found.length>1)throw new ToolError("Duplicate customer names; reconcile them before editing.");
   const current=found[0],next={...(current??{id:crypto.randomUUID()}),...fields};
   return {data:{...state.data,customers:current?customers.map(x=>x===current?next:x):[...customers,next]},result:{customer:next}};
  });
 }
 if(action==="save_inventory"){
  const sku=id(info.sku),name=inputText(info.name,"item name");
  const allowedText=["purity","metalColour","length","diamondColour","diamondClarity","category"];
  const allowedNumbers=["retail","wholesale","weight","stoneWeightCt","totalDiamondCt"];
  const patch:RecordData={sku,name};
  for(const k of allowedText){if(info[k]!==undefined)patch[k]=inputText(info[k],k);}
  for(const k of allowedNumbers){if(info[k]!==undefined){const v=info[k];if(k==="retail"||k==="wholesale")patch[k]=managedMoney(v,k);else{if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>1000000||Math.abs(v*10000-Math.round(v*10000))>0.00001)throw new ToolError("Invalid jewellery weight: "+k);patch[k]=v;}}}
  if(info.qty!==undefined){if(!Number.isInteger(info.qty)||info.qty<0||info.qty>100000)throw new ToolError("Invalid quantity.");patch.qty=info.qty;}
  if(info.status!==undefined){if(!["Available","Reserved","Out of stock"].includes(info.status))throw new ToolError("Set sold status through linked invoice.");patch.status=info.status;}
  return await writeManaged(db,business,user,state=>{
   const stock=stockRecords(state),found=stock.filter(x=>x.sku===sku);
   if(found.length>1)throw new ToolError("Duplicate SKU in inventory.");
   const old=found[0];
   if(old?.saleInvoice && ((patch.qty!==undefined&&patch.qty!==old.qty)||(patch.status!==undefined&&patch.status!==old.status)))throw new ToolError("Sold inventory can only change through sales reconciliation.");
   if(!old&&patch.qty===undefined)throw new ToolError("Quantity is required for a new inventory item.");
   const next={...(old??{id:crypto.randomUUID(),status:"Available",category:"Diamond"}),...patch};
   return {data:{...state.data,stock:old?stock.map(x=>x===old?next:x):[...stock,next]},result:{stock:next}};
  });
 }
 if(action==="record_payment"){
  const no=id(info.number),paid=managedMoney(info.received,"total received");
  return await writeManaged(db,business,user,state=>{
   const matches=state.invoices.filter(x=>x.no===no);
   if(matches.length!==1)throw new ToolError("Invoice not uniquely found.");
   const old=matches[0],total=amount(Number(old.total));
   if(paid>total)throw new ToolError("Received cannot exceed invoice total.");
   if(info.expected_received!==undefined&&amount(info.expected_received)!==amount(Number(old.received)))throw new ToolError("Received changed; refresh before payment update.");
   const next={...old,received:paid,balance:Math.round((total-paid)*100)/100};
   return {data:{...state.data,invoices:state.invoices.map(x=>x===old?next:x)},result:{invoice:invoiceResult(next)}};
  });
 }
 if(action==="save_purchase"||action==="edit_purchase"){
  const ref=id(info.ref),supplier=inputText(info.supplier,"supplier");
  if(action==="save_purchase"){
   const sku=id(info.sku),item=inputText(info.item,"purchase item"),date=managedDate(info.date,"purchase date");
   const qty=info.qty===undefined?1:info.qty;if(!Number.isInteger(qty)||qty<1||qty>100000)throw new ToolError("Invalid purchase quantity.");
   const subtotal=managedMoney(info.subtotal,"subtotal"),shipping=managedMoney(info.shipping??0,"shipping"),duty=managedMoney(info.duty??0,"duty");
   const cost=Math.round((subtotal+shipping+duty)*100)/100;
   return await writeManaged(db,business,user,state=>{
    const purchases=purchaseRecords(state),matches=purchases.filter(x=>x.ref===ref&&x.supplier===supplier);
    if(matches.length>1)throw new ToolError("Duplicate supplier purchase.");
    if(matches.length){
     if(Number(matches[0].cost)===cost&&matches[0].sku===sku)return {data:state.data,result:{purchase:matches[0]}};
     throw new ToolError("Supplier reference exists. Use edit_purchase.");
    }
    const stock=stockRecords(state),existingStock=stock.filter(x=>x.sku===sku);
    if(existingStock.length>1)throw new ToolError("Multiple stock entries share this SKU.");
    if(existingStock[0]&&(existingStock[0].saleInvoice||existingStock[0].status==="Sold"))throw new ToolError("Existing stock is sold; reconcile before adding another purchase.");
    const purchase={id:crypto.randomUUID(),ref,supplier,sku,item,date,qty,subtotal,shipping,other:duty,cost,currency:"USD",status:"Unconfirmed",source:"Supplier invoice"};
    const itemStock={id:crypto.randomUUID(),sku,name:item,qty,status:"Available",category:"Diamond",wholesale:cost,retail:0};
    const recordedStock=existingStock[0]?{...existingStock[0],wholesale:cost}:itemStock;
    const stockItems=existingStock[0]?stock.map(x=>x===existingStock[0]?recordedStock:x):[...stock,recordedStock];
    return {data:{...state.data,purchases:[...purchases,purchase],stock:stockItems},result:{purchase,stock:recordedStock}};
   });
  }
  const subtotal=managedMoney(info.subtotal,"subtotal"),shipping=managedMoney(info.shipping??0,"shipping"),duty=managedMoney(info.duty??0,"duty");
  const cost=Math.round((subtotal+shipping+duty)*100)/100;
  return await writeManaged(db,business,user,state=>{
   const purchases=purchaseRecords(state),matches=purchases.filter(x=>x.ref===ref&&x.supplier===supplier);
   if(matches.length!==1)throw new ToolError("Purchase not uniquely found.");
   const old=matches[0];
   if(info.expected_cost!==undefined&&amount(info.expected_cost)!==amount(Number(old.cost)))throw new ToolError("Purchase cost changed; refresh first.");
   const next={...old,subtotal,shipping,other:duty,cost};
   const invoice=state.invoices.find(x=>x.no===old.linkedSalesInvoice);
   if(old.linkedSalesInvoice&&!invoice)throw new ToolError("Linked invoice missing.");
   let data:RecordData={...state.data,purchases:purchases.map(x=>x===old?next:x)};
   if(invoice){
    if(invoice.internalPurchaseId!==old.id)throw new ToolError("Purchase linkage mismatch.");
    const partners=Number(invoice.profitSplitCount||1),profitCents=Math.round(amount(Number(invoice.total))*100)-Math.round(cost*100);
    const b=Math.trunc(profitCents/partners),rem=profitCents-b*partners;
    const shares=Array.from({length:partners},(_,i)=>(b+(i<Math.abs(rem)?Math.sign(rem):0))/100);
    const edited={...invoice,internalCost:cost,internalSupplierInvoice:subtotal,internalShipping:shipping,internalDuty:duty,internalProfit:profitCents/100,profitPerPerson:shares[0],profitPartnerShares:shares};
    data={...data,invoices:state.invoices.map(x=>x===invoice?edited:x)};
    data=soldStockData(data,edited);
   }else{
    const stock=stockRecords(state).map(x=>x.sku===old.sku&&!x.saleInvoice?{...x,wholesale:cost}:x);
    data={...data,stock};
   }
   return {data,result:{purchase:next,linkedInvoice:invoice?.no??null,profit:invoice?Number(invoice.total)-cost:null}};
  });
 }
 if(action==="update_quotation"){
  const qid=id(info.id);
  const patch:RecordData={};
  for(const k of ["client_name","design_code","ring_size","metal"]){if(info[k]!==undefined)patch[k]=inputText(info[k],k);}
  if(info.selling_price!==undefined)patch.selling_price=managedMoney(info.selling_price,"selling price");
  if(info.diamond_details!==undefined){const details=record(info.diamond_details);if(JSON.stringify(details).length>16000)throw new ToolError("Diamond details too large.");patch.diamond_details=details;}
  if(!Object.keys(patch).length)throw new ToolError("No quotation fields provided.");
  const [old]=await db.rows<RecordData>("hataki_quotations",{id:"eq."+qid,business_id:"eq."+business,select:exposedQuote});
  if(!old)throw new ToolError("Quotation not found.");
  if(patch.diamond_details){const deepMerge=(orig:RecordData,delta:RecordData):RecordData=>{const result={...orig};for(const [key,val] of Object.entries(delta)){const prev=result[key];result[key]=(val&&typeof val==="object"&&!Array.isArray(val)&&prev&&typeof prev==="object"&&!Array.isArray(prev))?deepMerge(prev as RecordData,val as RecordData):val;}return result;};patch.diamond_details=deepMerge(record(old.diamond_details||{}),record(patch.diamond_details));}
  const changes=Object.fromEntries(Object.entries(patch).filter(([k,v])=>!equal(old[k],v)));
  if(!Object.keys(changes).length)return {quotation:quoteResult(old),updated:false};
  const updated=await db.rows<RecordData>("hataki_quotations",{id:"eq."+qid,business_id:"eq."+business,updated_at:"eq."+old.updated_at,select:exposedQuote},"PATCH",{...changes,updated_at:new Date().toISOString()});
  if(updated.length!==1)throw new ToolError("Quotation changed during edit. Refresh first.");
  return {quotation:quoteResult(updated[0]),updated:true};
 }
 if(action==="replace_product_video"){
  if(info.replace!==true)throw new ToolError("Set replace=true to confirm replacing an existing product video.");
  const videoId=id(info.id),title=inputText(info.title,"title"),description=inputText(info.description,"description",2000);
  const [existing]=await productVideos(db,business,{id:videoId,limit:1});
  if(!existing)throw new ToolError("Product video not found.");
  const bytes=await downloadAttachment(fileArg,maxVideoBytes);
  if(bytes.length<16||String.fromCharCode(...bytes.subarray(4,8))!=="ftyp")throw new ToolError("Supply an MP4.");
  const path=await uploadObject(db,"hataki-videos",business+"/"+videoId,bytes,{ext:"mp4",mime:"video/mp4"});
  const changed=await db.rows<RecordData>("hataki_product_videos",{business_id:"eq."+business,id:"eq."+videoId,path:"eq."+existing.path,select:"id,title,description,path,created_at"},"PATCH",{title,description,path});
  if(changed.length!==1)throw new ToolError("Video changed concurrently.");
  return {video:videoResult(changed[0]),updated:true};
 }
 if(action==="upload_product_photo"){
  const sku=id(info.sku),bytes=await downloadAttachment(fileArg),format=formatOf(bytes,"cad");
  const existing=stockRecords(state).filter(x=>x.sku===sku);
  if(existing.length!==1)throw new ToolError("Inventory SKU not uniquely found.");
  const path=await uploadObject(db,"hataki-cad",business+"/inventory/"+sku,bytes,format);
  const fullPath="hataki-cad/"+path;
  return await writeManaged(db,business,user,state=>{
   const stock=stockRecords(state),matches=stock.filter(x=>x.sku===sku);
   if(matches.length!==1)throw new ToolError("Inventory SKU not uniquely found.");
   const old=matches[0];
   if(old.imagePath&&old.imagePath!==fullPath&&info.replace!==true)throw new ToolError("Image exists. Set replace=true to replace it.");
   const next={...old,imagePath:fullPath};
   return {data:{...state.data,stock:stock.map(x=>x===old?next:x)},result:{sku,imagePath:fullPath}};
  });
 }
 throw new ToolError("Unknown management action. Call business_capabilities.");
}
async function execute(name: string, args: RecordData, db: Backend, user: User) {
  const business = await businessFor(db, user);
  switch (name) {
    case "business_capabilities": return {actions:managedActions,format:"manage_business(action,data,file?)"};
    case "manage_business": return await manageBusiness(db,business,user,args);
    case "upload_product_video": return await uploadProductVideo(db, business, args);
    case "list_product_videos": return { videos: (await productVideos(db, business, args)).map(videoResult) };
    case "attach_purchase_invoice": return await attachPurchaseInvoice(db, business, user, args);
    case "record_purchase_and_profit": return await recordPurchase(db,business,user,args);
    case "list_quotations": return await quotations(db, business, args);
    case "create_quotation": return await createQuotation(db, business, args);
    case "update_quotation_price": return await updateQuotationPrice(db, business, args);
    case "attach_quotation_file": return await attachQuotationFile(db, business, args);
    case "list_invoices": return await invoices(db, business, args);
    case "sync_sold_inventory": return await syncSoldInventory(db,business,user,args);
    case "list_inventory": return {stock:stockRecords(await snapshot(db,business)).filter(x=>args.sku===undefined||x.sku===inputText(args.sku,"SKU")).slice(0,count(args.limit))};
    case "update_sales_invoice": return await updateInvoice(db,business,user,args);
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
  if (request.method === "GET" && path.endsWith("/health")) return json({ status: "online", mode: "oauth", version: "1.8.0" });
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
        capabilities: { tools: {} }, serverInfo: { name: "hataki-mcp", version: "1.8.0" },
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
