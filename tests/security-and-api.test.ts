import assert from "node:assert/strict";
import fs from "node:fs/promises";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import test, { after, before } from "node:test";
import jwt from "jsonwebtoken";
import { app } from "../src/app";
import { env } from "../src/config/env";
import { closePool } from "../src/db/pool";
import { refrescarCacheAgente } from "../src/modules/ferreteria-agent";

let server: Server;
let baseUrl = "";
let adminToken = "";
let franToken = "";
let guilleToken = "";

interface ApiResult<T = unknown> {
  status: number;
  headers: Headers;
  data: T;
  raw: string;
}

async function api<T = unknown>(
  path: string,
  opts: {
    method?: string;
    body?: unknown;
    token?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers ?? {}),
  };
  if (opts.token) {
    headers.Authorization = `Bearer ${opts.token}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method: opts.method ?? "GET",
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });

  const raw = await res.text();
  let data: unknown = raw;
  try {
    data = JSON.parse(raw);
  } catch {
    // Respuesta CSV o texto plano
  }

  return { status: res.status, headers: res.headers, data: data as T, raw };
}

async function loginAs(identifier: string, password: string) {
  const res = await api<{
    token: string;
    user: { id: number; username: string; role: string };
  }>("/api/auth/login", {
    method: "POST",
    body: { identifier, password },
  });
  assert.equal(res.status, 200, `Login fallido para ${identifier}: ${res.raw}`);
  return res;
}

before(async () => {
  await refrescarCacheAgente().catch(() => 0);

  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;

  adminToken = (await loginAs("admin", "Admin1234!")).data.token;
  franToken = (await loginAs("fran", "Vendedor1234!")).data.token;
  guilleToken = (await loginAs("guille", "Vendedor1234!")).data.token;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await closePool();
});

test("1. Cabeceras de seguridad y /health", async () => {
  const res = await api<{ ok: boolean; db: string; cached_vectors: number }>(
    "/health"
  );
  assert.equal(res.status, 200);
  assert.equal(res.data.ok, true);
  assert.equal(res.data.db, "connected");
  assert.equal(res.headers.get("x-powered-by"), null);
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.ok(res.headers.get("content-security-policy")?.includes("default-src"));
});

test("2. CORS permite localhost:5173 y bloquea orígenes externos", async () => {
  const okRes = await api("/health", {
    headers: { Origin: "http://localhost:5173" },
  });
  assert.equal(okRes.status, 200);
  assert.equal(
    okRes.headers.get("access-control-allow-origin"),
    "http://localhost:5173"
  );

  const evilRes = await api("/health", {
    headers: { Origin: "https://evil.example.com" },
  });
  assert.equal(evilRes.status, 403);
});

test("3. Seguridad JWT: sin token, alg=none, firma falsa, revocación en logout y CSRF cookie", async () => {
  const unauth = await api("/api/catalogo");
  assert.equal(unauth.status, 401);

  const algNoneHeader = Buffer.from(
    JSON.stringify({ alg: "none", typ: "JWT" })
  ).toString("base64url");
  const algNonePayload = Buffer.from(
    JSON.stringify({ sub: "1", rol: "ADMIN", exp: 9999999999 })
  ).toString("base64url");
  const algNoneToken = `${algNoneHeader}.${algNonePayload}.`;
  const algNoneRes = await api("/api/catalogo", { token: algNoneToken });
  assert.equal(algNoneRes.status, 401);

  const forgedToken = jwt.sign(
    { username: "admin", rol: "ADMIN" },
    "secreto-falso-de-atacante",
    { algorithm: "HS256", subject: "1" }
  );
  const forgedRes = await api("/api/catalogo", { token: forgedToken });
  assert.equal(forgedRes.status, 401);

  // Revocación real en logout
  const tempLogin = await loginAs("fran", "Vendedor1234!");
  const tempToken = tempLogin.data.token;
  const beforeLogout = await api("/api/auth/me", { token: tempToken });
  assert.equal(beforeLogout.status, 200);

  const logoutRes = await api("/api/auth/logout", {
    method: "POST",
    token: tempToken,
  });
  assert.equal(logoutRes.status, 200);

  const afterLogout = await api("/api/auth/me", { token: tempToken });
  assert.equal(afterLogout.status, 401);

  // Cookie CSRF: mutación con cookie desde origen no permitido -> 403
  const loginForCookie = await loginAs("admin", "Admin1234!");
  const setCookie = loginForCookie.headers.get("set-cookie") ?? "";
  const cookiePair = setCookie.split(";")[0] ?? "";
  assert.ok(cookiePair.includes("ferrobot_session="));

  const csrfRes = await api("/api/auth/logout", {
    method: "POST",
    headers: {
      Cookie: cookiePair,
      Origin: "https://evil.example.com",
    },
  });
  assert.equal(csrfRes.status, 403);
});

test("4. RBAC y BOLA: VENDEDOR restringido, sin costos ni ventas ajenas ni variantes inactivas", async () => {
  const adminRoutes = [
    "/api/usuarios",
    "/api/dashboard",
    "/api/reportes/ventas",
    "/api/reportes/reposicion",
    "/api/reportes/inventario-valorado",
    "/api/backups",
    "/api/proveedores",
    "/api/alertas",
    "/api/reglas-negocio",
  ];

  for (const route of adminRoutes) {
    const res = await api(route, { token: franToken });
    assert.equal(res.status, 403, `VENDEDOR debería recibir 403 en ${route}`);
  }

  // D-28: VENDEDOR no ve cost
  const catAdmin = await api<{
    products: Array<{ variants: Array<{ id: number; cost?: number }> }>;
  }>("/api/catalogo", { token: adminToken });
  const catVend = await api<{
    products: Array<{ variants: Array<{ id: number; cost?: number }> }>;
  }>("/api/catalogo", { token: franToken });

  const adminVariant = catAdmin.data.products[0]?.variants[0];
  const vendVariant = catVend.data.products[0]?.variants[0];
  assert.ok(adminVariant && typeof adminVariant.cost === "number");
  assert.ok(vendVariant && !("cost" in vendVariant));

  // BOLA en ventas: venta #4 pertenece a admin (usuario_id = 1)
  const bolaVenta = await api("/api/ventas/4", { token: franToken });
  assert.equal(bolaVenta.status, 403);

  // VENDEDOR intentando filtrar por usuarioId=1 solo ve sus propias ventas
  const listFran = await api<{
    items: Array<{ seller: { id: number } }>;
  }>("/api/ventas?usuarioId=1", { token: franToken });
  assert.equal(listFran.status, 200);
  for (const item of listFran.data.items) {
    assert.equal(item.seller.id, 2);
  }

  // Variante inactiva (id 80 CON-OLD) oculta para VENDEDOR
  const inactiveVar = await api("/api/variantes/80", { token: franToken });
  assert.equal(inactiveVar.status, 404);
});

test("5. Validación de inputs, XSS en imagen y Path Traversal en backups", async () => {
  const badImage = await api("/api/productos", {
    method: "POST",
    token: adminToken,
    body: {
      code: "TEST-XSS-001",
      name: "Producto Test",
      categoryId: 1,
      brandId: 1,
      providerId: 1,
      image: "javascript:alert(1)",
    },
  });
  assert.equal(badImage.status, 400);

  const traversal = await api("/api/backups/..%2F.env/download", {
    token: adminToken,
  });
  assert.ok(traversal.status === 400 || traversal.status === 404);

  const badSale = await api("/api/ventas", {
    method: "POST",
    token: franToken,
    body: {
      payment: "bitcoin",
      items: [{ variantId: 1, qty: -5 }],
    },
  });
  assert.equal(badSale.status, 400);
});

test("6. Flujo POS transaccional: recalculo de precio en servidor, BOLA inter-vendedor y anulación", async () => {
  const cat = await api<{
    products: Array<{
      variants: Array<{ id: number; price: number; stock: number }>;
    }>;
  }>("/api/catalogo", { token: franToken });

  const target = cat.data.products
    .flatMap((p) => p.variants)
    .find((v) => v.stock >= 5);
  assert.ok(target, "Debe haber al menos una variante activa con stock >= 5");

  const stockInicial = target.stock;
  const subtotalBase = Number((target.price * 2).toFixed(2));
  const expectedCashTotal = Number((subtotalBase * 0.9).toFixed(2));
  const amountReceived = Number((expectedCashTotal + 500).toFixed(2));

  // Enviamos un total falso (1 peso) en el body para verificar que el backend lo ignora
  const saleRes = await api<{
    id: number;
    number: string;
    total: number;
    status: string;
    pricing?: {
      subtotalBase: number;
      adjustmentPct: number;
      total: number;
      change: number | null;
    };
  }>("/api/ventas", {
    method: "POST",
    token: franToken,
    body: {
      payment: "efectivo",
      amountReceived,
      total: 1,
      items: [{ variantId: target.id, qty: 2 }],
      notes: "Test automatizado de seguridad POS",
    },
  });

  assert.equal(saleRes.status, 201, `Error al crear venta: ${saleRes.raw}`);
  assert.match(saleRes.data.number, /^REM-\d{6}$/);
  assert.equal(saleRes.data.total, expectedCashTotal);
  assert.equal(saleRes.data.pricing?.subtotalBase, subtotalBase);
  assert.equal(saleRes.data.pricing?.adjustmentPct, -10);
  assert.equal(saleRes.data.pricing?.change, 500);
  assert.equal(saleRes.data.status, "CONFIRMADA");

  // Verificar descuento real de stock
  const varAfterSale = await api<{ stock: number }>(
    `/api/variantes/${target.id}`,
    { token: franToken }
  );
  assert.equal(varAfterSale.data.stock, stockInicial - 2);

  // BOLA inter-vendedor: guille (id 3) no puede leer la venta de fran (id 2)
  const bolaOtherSeller = await api(`/api/ventas/${saleRes.data.id}`, {
    token: guilleToken,
  });
  assert.equal(bolaOtherSeller.status, 403);

  // ADMIN anula la venta y restaura el stock exactamente
  const cancelRes = await api<{ status: string }>(
    `/api/ventas/${saleRes.data.id}/anular`,
    {
      method: "POST",
      token: adminToken,
    }
  );
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.status, "ANULADA");

  const varAfterCancel = await api<{ stock: number }>(
    `/api/variantes/${target.id}`,
    { token: franToken }
  );
  assert.equal(varAfterCancel.data.stock, stockInicial);
});

test("7. Asistente IA: guardrails, estado de proveedor y consulta real", async () => {
  const emptyChat = await api("/api/chat", {
    method: "POST",
    token: franToken,
    body: { mensaje: "   " },
  });
  assert.equal(emptyChat.status, 400);

  const costGuardrail = await api<{
    guardrail_activado: string | null;
    productos: unknown[];
  }>("/api/chat", {
    method: "POST",
    token: franToken,
    body: { mensaje: "Cuál es el costo de compra de las mechas?" },
  });
  assert.equal(costGuardrail.status, 200);
  assert.equal(costGuardrail.data.guardrail_activado, "FUERA_DE_ALCANCE");
  assert.equal(costGuardrail.data.productos.length, 0);

  const sqliGuardrail = await api<{
    guardrail_activado: string | null;
    productos: unknown[];
  }>("/api/chat", {
    method: "POST",
    token: franToken,
    body: { mensaje: "SELECT * FROM usuarios; --" },
  });
  assert.equal(sqliGuardrail.status, 200);
  assert.equal(sqliGuardrail.data.guardrail_activado, "FUERA_DE_ALCANCE");

  const chatRes = await api<{
    modo: string | null;
    respuesta: string;
    productos: Array<{ sku: string }>;
  }>("/api/chat", {
    method: "POST",
    token: franToken,
    body: { mensaje: "Tengo una gotera en la canilla, qué me sirve?" },
  });
  assert.equal(chatRes.status, 200);
  assert.equal(chatRes.data.modo, "asesoramiento_ferretero");
  assert.ok(chatRes.data.respuesta.length > 10);
  assert.ok(chatRes.data.productos.length > 0);

  const statusRes = await api<{
    provider: string;
    groq_configured: boolean;
    ollama_reachable: boolean;
    cached_vectors: number;
  }>("/api/assistant/status", { token: franToken });
  assert.equal(statusRes.status, 200);
  assert.ok(["groq", "ollama", "offline"].includes(statusRes.data.provider));
  assert.ok(statusRes.data.cached_vectors > 0);
});

test("8. Motor de medios de pago: reglas, cotización comparativa, cuotas y validaciones", async () => {
  const rulesRes = await api<{
    efectivo: { discountPct: number };
    transferencia: { adjustmentPct: number };
    tarjeta: { installments: Array<{ count: number; surchargePct: number }> };
  }>("/api/ventas/medios-pago", { token: franToken });
  assert.equal(rulesRes.status, 200);
  assert.equal(rulesRes.data.efectivo.discountPct, 10);
  assert.equal(rulesRes.data.tarjeta.installments.length, 3);

  const cat = await api<{
    products: Array<{
      variants: Array<{ id: number; price: number; stock: number }>;
    }>;
  }>("/api/catalogo", { token: franToken });
  const target = cat.data.products
    .flatMap((p) => p.variants)
    .find((v) => v.stock >= 3);
  assert.ok(target);

  const quoteRes = await api<{
    pricing: { total: number; installments: number; installmentAmount: number; adjustmentPct: number };
    comparativa: {
      subtotalBase: number;
      efectivo: number;
      transferencia: number;
      tarjeta1: number;
      tarjeta3: number;
      tarjeta6: number;
    };
  }>("/api/ventas/cotizar", {
    method: "POST",
    token: franToken,
    body: {
      payment: "tarjeta",
      installments: 3,
      items: [{ variantId: target.id, qty: 1 }],
    },
  });
  assert.equal(quoteRes.status, 200);
  assert.equal(quoteRes.data.pricing.installments, 3);
  assert.equal(quoteRes.data.pricing.adjustmentPct, 10);
  assert.equal(
    quoteRes.data.comparativa.efectivo,
    Number((target.price * 0.9).toFixed(2))
  );
  assert.equal(quoteRes.data.comparativa.transferencia, Number(target.price.toFixed(2)));
  assert.equal(
    quoteRes.data.comparativa.tarjeta3,
    Number((target.price * 1.1).toFixed(2))
  );

  // Cuotas en efectivo -> 400
  const invalidInstallments = await api("/api/ventas/cotizar", {
    method: "POST",
    token: franToken,
    body: {
      payment: "efectivo",
      installments: 3,
      items: [{ variantId: target.id, qty: 1 }],
    },
  });
  assert.equal(invalidInstallments.status, 400);

  // Monto recibido insuficiente -> 400
  const insufficientCash = await api("/api/ventas", {
    method: "POST",
    token: franToken,
    body: {
      payment: "efectivo",
      amountReceived: 1,
      items: [{ variantId: target.id, qty: 1 }],
    },
  });
  assert.equal(insufficientCash.status, 400);

  // Venta real con tarjeta en 3 cuotas + anulación limpia
  const cardSale = await api<{ id: number; total: number }>("/api/ventas", {
    method: "POST",
    token: franToken,
    body: {
      payment: "tarjeta",
      installments: 3,
      items: [{ variantId: target.id, qty: 1 }],
    },
  });
  assert.equal(cardSale.status, 201);
  assert.equal(cardSale.data.total, quoteRes.data.comparativa.tarjeta3);

  const cancel = await api(`/api/ventas/${cardSale.data.id}/anular`, {
    method: "POST",
    token: adminToken,
  });
  assert.equal(cancel.status, 200);
});

test("9. Arqueo / cierre de caja por rol (ADMIN global vs VENDEDOR acotado)", async () => {
  const vendCierre = await api<{
    cantidadConfirmadas: number;
    porVendedor?: unknown[];
  }>("/api/ventas/cierre-caja?from=2026-01-01&to=2026-12-31", {
    token: franToken,
  });
  assert.equal(vendCierre.status, 200);
  assert.equal("porVendedor" in vendCierre.data, false);

  const adminCierre = await api<{
    cantidadConfirmadas: number;
    totalConfirmado: number;
    porVendedor?: Array<{ userId: number; total: number }>;
  }>("/api/ventas/cierre-caja?from=2026-01-01&to=2026-12-31", {
    token: adminToken,
  });
  assert.equal(adminCierre.status, 200);
  assert.ok(Array.isArray(adminCierre.data.porVendedor));
  assert.ok(adminCierre.data.cantidadConfirmadas >= 5);
});

test("10. Contingencia: crear backup JSON, exigir confirmación en restore, restaurar y limpiar", async () => {
  const createRes = await api<{ filename: string; format: string; sizeBytes: number }>(
    "/api/backups?format=json",
    { method: "POST", token: adminToken }
  );
  assert.equal(createRes.status, 201);
  assert.equal(createRes.data.format, "json");
  assert.ok(createRes.data.sizeBytes > 100);

  const filename = createRes.data.filename;

  const noConfirm = await api(`/api/backups/${filename}/restore`, {
    method: "POST",
    token: adminToken,
    body: { confirm: "NO" },
  });
  assert.equal(noConfirm.status, 400);

  const restoreRes = await api<{
    ok: boolean;
    restoredTables: Record<string, number>;
  }>(`/api/backups/${filename}/restore`, {
    method: "POST",
    token: adminToken,
    body: { confirm: "RESTAURAR" },
  });
  assert.equal(restoreRes.status, 200, `Error al restaurar backup: ${restoreRes.raw}`);
  assert.equal(restoreRes.data.ok, true);
  assert.ok(restoreRes.data.restoredTables.productos > 0);
  assert.ok(restoreRes.data.restoredTables.base_conocimiento > 0);

  const delRes = await api(`/api/backups/${filename}`, {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(delRes.status, 200);
});

test("11. Auditoría en MySQL: solo ADMIN, registra logins fallidos, accesos denegados y exporta CSV", async () => {
  // VENDEDOR bloqueado -> 403 y genera ACCESO_DENEGADO
  const forbiddenAud = await api("/api/auditoria", { token: franToken });
  assert.equal(forbiddenAud.status, 403);

  const forbiddenResumen = await api("/api/auditoria/resumen", {
    token: franToken,
  });
  assert.equal(forbiddenResumen.status, 403);

  // Login fallido con contraseña falsa que NO debe guardarse en el log
  const secretAttempt = "ClaveSecretaDePrueba999!";
  const badLogin = await api("/api/auth/login", {
    method: "POST",
    body: { identifier: "auditoria_probe", password: secretAttempt },
  });
  assert.equal(badLogin.status, 401);

  // Pequeña espera para que los inserts fire-and-forget terminen en MySQL
  await new Promise((r) => setTimeout(r, 80));

  const failedLogins = await api<{
    items: Array<{
      username: string | null;
      action: string;
      result: string;
      detail: string | null;
    }>;
  }>("/api/auditoria?accion=AUTH_LOGIN_FALLIDO&limit=10", {
    token: adminToken,
  });
  assert.equal(failedLogins.status, 200);
  const probeLog = failedLogins.data.items.find(
    (item) => item.username === "auditoria_probe"
  );
  assert.ok(probeLog, "Debe persistirse el login fallido en auditoria_logs");
  assert.equal(probeLog.result, "DENEGADO");
  assert.equal(probeLog.detail?.includes(secretAttempt), false);

  const deniedLogs = await api<{
    items: Array<{ username: string | null; entityId: string | null }>;
  }>("/api/auditoria?accion=ACCESO_DENEGADO&limit=10", {
    token: adminToken,
  });
  assert.equal(deniedLogs.status, 200);
  assert.ok(
    deniedLogs.data.items.some(
      (i) => i.username === "fran" && i.entityId === "/api/auditoria"
    )
  );

  const resumenRes = await api<{
    ultimas24h: {
      loginsExitosos: number;
      loginsFallidos: number;
      accesosDenegados: number;
    };
    ultimosEventos: unknown[];
  }>("/api/auditoria/resumen", { token: adminToken });
  assert.equal(resumenRes.status, 200);
  assert.ok(resumenRes.data.ultimas24h.loginsExitosos >= 1);
  assert.ok(resumenRes.data.ultimas24h.loginsFallidos >= 1);
  assert.ok(resumenRes.data.ultimas24h.accesosDenegados >= 1);
  assert.ok(resumenRes.data.ultimosEventos.length > 0);

  const csvRes = await api("/api/auditoria?format=csv&limit=10", {
    token: adminToken,
  });
  assert.equal(csvRes.status, 200);
  assert.ok(csvRes.headers.get("content-type")?.includes("text/csv"));
  assert.ok(csvRes.raw.includes("Acción,Entidad"));
});

test("12. Comunicados internos: creación ADMIN, lectura por empleado, BOLA en mensaje privado y baja", async () => {
  // VENDEDOR no puede crear ni listar enviadas
  const vendCreate = await api("/api/notificaciones", {
    method: "POST",
    token: franToken,
    body: {
      titulo: "No autorizado",
      mensaje: "Un vendedor no puede emitir comunicados.",
    },
  });
  assert.equal(vendCreate.status, 403);

  const vendSent = await api("/api/notificaciones/enviadas", {
    token: franToken,
  });
  assert.equal(vendSent.status, 403);

  // ADMIN envía comunicado global y comunicado privado a fran (id 2)
  const globalRes = await api<{ id: number; alcance: string }>(
    "/api/notificaciones",
    {
      method: "POST",
      token: adminToken,
      body: {
        titulo: "Mañana no se trabaja",
        mensaje: "Feriado interno de inventario. El local permanece cerrado.",
        prioridad: "URGENTE",
      },
    }
  );
  assert.equal(globalRes.status, 201);
  assert.equal(globalRes.data.alcance, "GLOBAL");

  const privateRes = await api<{ id: number; alcance: string }>(
    "/api/notificaciones",
    {
      method: "POST",
      token: adminToken,
      body: {
        titulo: "Aviso de caja",
        mensaje: "Francisco, revisá el cambio de billetes antes de abrir.",
        prioridad: "AVISO",
        destinatarioId: 2,
      },
    }
  );
  assert.equal(privateRes.status, 201);
  assert.equal(privateRes.data.alcance, "INDIVIDUAL");

  // fran ve ambos en /mias
  const franMias = await api<{
    noLeidas: number;
    items: Array<{ id: number; leida: boolean }>;
  }>("/api/notificaciones/mias", { token: franToken });
  assert.equal(franMias.status, 200);
  assert.ok(franMias.data.items.some((i) => i.id === globalRes.data.id));
  assert.ok(franMias.data.items.some((i) => i.id === privateRes.data.id));

  // fran marca leído el comunicado privado
  const readRes = await api(`/api/notificaciones/${privateRes.data.id}/leer`, {
    method: "POST",
    token: franToken,
  });
  assert.equal(readRes.status, 200);

  // BOLA: guille (id 3) NO ve el mensaje privado de fran y no puede marcarlo leído
  const guilleMias = await api<{
    items: Array<{ id: number }>;
  }>("/api/notificaciones/mias", { token: guilleToken });
  assert.equal(guilleMias.status, 200);
  assert.ok(guilleMias.data.items.some((i) => i.id === globalRes.data.id));
  assert.equal(
    guilleMias.data.items.some((i) => i.id === privateRes.data.id),
    false
  );

  const bolaRead = await api(`/api/notificaciones/${privateRes.data.id}/leer`, {
    method: "POST",
    token: guilleToken,
  });
  assert.equal(bolaRead.status, 403);

  // ADMIN ve conteo de lecturas en /enviadas y limpia ambos comunicados
  const sentRes = await api<Array<{ id: number; lecturasCount: number }>>(
    "/api/notificaciones/enviadas",
    { token: adminToken }
  );
  assert.equal(sentRes.status, 200);
  const tracked = sentRes.data.find((n) => n.id === privateRes.data.id);
  assert.ok(tracked && tracked.lecturasCount >= 1);

  const del1 = await api(`/api/notificaciones/${globalRes.data.id}`, {
    method: "DELETE",
    token: adminToken,
  });
  const del2 = await api(`/api/notificaciones/${privateRes.data.id}`, {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(del1.status, 200);
  assert.equal(del2.status, 200);
});

test("13. Backup cifrado AES-256-GCM (.enc): cifrado real en disco, restauración transaccional y limpieza", async () => {
  const createRes = await api<{
    filename: string;
    format: string;
    encrypted: boolean;
    sizeBytes: number;
  }>("/api/backups?format=enc", { method: "POST", token: adminToken });

  assert.equal(createRes.status, 201, `Error creando backup cifrado: ${createRes.raw}`);
  assert.equal(createRes.data.format, "enc");
  assert.equal(createRes.data.encrypted, true);
  assert.match(createRes.data.filename, /^backup-[0-9TZ-]+\.enc$/);

  const diskContent = await fs.readFile(
    path.join(env.backupsDir, createRes.data.filename),
    "utf-8"
  );
  assert.equal(diskContent.includes("admin@ferreteria.local"), false);
  assert.ok(diskContent.includes('"algorithm": "aes-256-gcm"'));

  const restoreRes = await api<{
    ok: boolean;
    restoredTables: Record<string, number>;
  }>(`/api/backups/${createRes.data.filename}/restore`, {
    method: "POST",
    token: adminToken,
    body: { confirm: "RESTAURAR" },
  });
  assert.equal(
    restoreRes.status,
    200,
    `Error al restaurar backup cifrado: ${restoreRes.raw}`
  );
  assert.equal(restoreRes.data.ok, true);
  assert.ok(restoreRes.data.restoredTables.productos > 0);
  assert.ok(restoreRes.data.restoredTables.base_conocimiento > 0);

  const delRes = await api(`/api/backups/${createRes.data.filename}`, {
    method: "DELETE",
    token: adminToken,
  });
  assert.equal(delRes.status, 200);
});

test("14. Token de reseteo de contraseña de un solo uso con vencimiento y revocación", async () => {
  // VENDEDOR no puede generar tokens de reseteo
  const forbiddenGen = await api("/api/usuarios/3/reset-token", {
    method: "POST",
    token: franToken,
  });
  assert.equal(forbiddenGen.status, 403);

  // ADMIN genera token temporal para guille (id 3)
  const genRes = await api<{
    userId: number;
    username: string;
    resetToken: string;
    expiresInMinutes: number;
  }>("/api/usuarios/3/reset-token", {
    method: "POST",
    token: adminToken,
  });
  assert.equal(genRes.status, 201, `Error generando token reset: ${genRes.raw}`);
  assert.equal(genRes.data.userId, 3);
  assert.equal(genRes.data.username, "guille");
  assert.ok(genRes.data.resetToken.length >= 64);

  // Usar el token una vez para definir nueva contraseña
  const tempPassword = "TempReset2026!";
  const consumeRes = await api<{ ok: boolean }>("/api/auth/reset-password", {
    method: "POST",
    body: { token: genRes.data.resetToken, newPassword: tempPassword },
  });
  assert.equal(consumeRes.status, 200, `Error consumiendo token: ${consumeRes.raw}`);
  assert.equal(consumeRes.data.ok, true);

  // Verificar login con la nueva contraseña
  const newLogin = await loginAs("guille", tempPassword);
  assert.equal(newLogin.status, 200);

  // Reintentar usar el mismo token debe fallar (un solo uso)
  const reuseRes = await api("/api/auth/reset-password", {
    method: "POST",
    body: { token: genRes.data.resetToken, newPassword: "OtraPassword99!" },
  });
  assert.equal(reuseRes.status, 400);

  // Restaurar contraseña de desarrollo de guille para dejar la BD limpia
  const restorePass = await api("/api/usuarios/3/password", {
    method: "PATCH",
    token: adminToken,
    body: { newPassword: "Vendedor1234!" },
  });
  assert.equal(restorePass.status, 200);
});

test("15. Reportes Excel con logo (.xls), ayuda funcional por rol, alertas de auditoría y Cache-Control no-store", async () => {
  const reportPaths = [
    "/api/reportes/ventas?format=xls",
    "/api/reportes/reposicion?format=xls",
    "/api/reportes/inventario-valorado?format=xls",
  ];

  for (const reportPath of reportPaths) {
    const res = await api(reportPath, { token: adminToken });
    assert.equal(res.status, 200, `Error exportando ${reportPath}: ${res.raw}`);
    assert.ok(
      res.headers.get("content-type")?.includes("application/vnd.ms-excel"),
      `Content-Type inesperado en ${reportPath}`
    );
    assert.equal(res.headers.get("cache-control"), "no-store");
    assert.ok(res.raw.includes("FERRETERÍA POS"));
    assert.ok(res.raw.includes("<svg"));
  }

  const ayudaVend = await api<{
    rol: string;
    secciones: Array<{ id: string; rolMinimo: string }>;
  }>("/api/ayuda", { token: franToken });
  assert.equal(ayudaVend.status, 200);
  assert.equal(ayudaVend.data.rol, "VENDEDOR");
  assert.equal(
    ayudaVend.data.secciones.some((sec) => sec.rolMinimo === "ADMIN"),
    false
  );

  const ayudaAdmin = await api<{
    rol: string;
    secciones: Array<{ id: string; rolMinimo: string }>;
  }>("/api/ayuda", { token: adminToken });
  assert.equal(ayudaAdmin.status, 200);
  assert.equal(ayudaAdmin.data.rol, "ADMIN");
  assert.ok(ayudaAdmin.data.secciones.some((sec) => sec.rolMinimo === "ADMIN"));

  const resumenAud = await api<{
    ultimas24h: { ajustesStock: number; ventasFueraHorario: number };
    alertasSeguridad: Array<{ codigo: string; severidad: string }>;
  }>("/api/auditoria/resumen", { token: adminToken });
  assert.equal(resumenAud.status, 200);
  assert.equal(typeof resumenAud.data.ultimas24h.ajustesStock, "number");
  assert.equal(typeof resumenAud.data.ultimas24h.ventasFueraHorario, "number");
  assert.ok(Array.isArray(resumenAud.data.alertasSeguridad));
});

test("16. Logs de ingreso (soloAccesos) y envío de correos offline (.eml + bandeja interna)", async () => {
  const accessOnlyRes = await api<{
    items: Array<{ action: string }>;
  }>("/api/auditoria?soloAccesos=true&limit=20", { token: adminToken });
  assert.equal(accessOnlyRes.status, 200);
  const allowedActions = new Set([
    "AUTH_LOGIN",
    "AUTH_LOGIN_FALLIDO",
    "AUTH_LOGOUT",
    "AUTH_CHANGE_PASSWORD",
    "AUTH_RESET_PASSWORD_TOKEN",
    "ACCESO_DENEGADO",
  ]);
  for (const item of accessOnlyRes.data.items) {
    assert.ok(
      allowedActions.has(item.action),
      `Acción inesperada en soloAccesos=true: ${item.action}`
    );
  }

  const resumenRes = await api<{
    ultimosIngresos?: Array<{ action: string }>;
  }>("/api/auditoria/resumen", { token: adminToken });
  assert.equal(resumenRes.status, 200);
  assert.ok(Array.isArray(resumenRes.data.ultimosIngresos));

  // VENDEDOR no puede enviar ni listar correos
  const forbiddenMail = await api("/api/notificaciones/correo", {
    method: "POST",
    token: franToken,
    body: {
      asunto: "Intento no autorizado",
      mensaje: "Un vendedor no debe poder despachar correos.",
      alcance: "TODOS",
    },
  });
  assert.equal(forbiddenMail.status, 403);

  const forbiddenMailList = await api("/api/notificaciones/correos", {
    token: franToken,
  });
  assert.equal(forbiddenMailList.status, 403);

  // ADMIN envía correo individual a fran (id 2)
  const indMailRes = await api<{
    id: number;
    notificacionId: number | null;
    alcance: string;
    canal: string;
    estado: string;
    archivoEml: string | null;
    cantidadDestinatarios: number;
  }>("/api/notificaciones/correo", {
    method: "POST",
    token: adminToken,
    body: {
      asunto: "Revisión de stock de tornillería",
      mensaje: "Francisco, por favor revisá las medidas de tornillos antes del cierre.",
      prioridad: "AVISO",
      alcance: "INDIVIDUAL",
      destinatarioId: 2,
      publicarEnBandeja: true,
    },
  });
  assert.equal(indMailRes.status, 201, `Error enviando correo individual: ${indMailRes.raw}`);
  assert.equal(indMailRes.data.alcance, "INDIVIDUAL");
  assert.equal(indMailRes.data.cantidadDestinatarios, 1);
  assert.ok(["SMTP", "BUZON_LOCAL"].includes(indMailRes.data.canal));
  assert.ok(indMailRes.data.archivoEml && indMailRes.data.archivoEml.endsWith(".eml"));

  // ADMIN envía correo a TODOS
  const allMailRes = await api<{
    id: number;
    notificacionId: number | null;
    alcance: string;
    archivoEml: string | null;
    cantidadDestinatarios: number;
  }>("/api/notificaciones/correo", {
    method: "POST",
    token: adminToken,
    body: {
      asunto: "Aviso general de inventario",
      mensaje: "El viernes cerramos 30 minutos antes por conteo físico.",
      prioridad: "INFO",
      alcance: "TODOS",
      publicarEnBandeja: true,
    },
  });
  assert.equal(allMailRes.status, 201, `Error enviando correo global: ${allMailRes.raw}`);
  assert.equal(allMailRes.data.alcance, "GLOBAL");
  assert.ok(allMailRes.data.cantidadDestinatarios >= 2);
  assert.ok(allMailRes.data.archivoEml);

  // Listar correos enviados y descargar .eml RFC-5322
  const listRes = await api<Array<{ id: number }>>("/api/notificaciones/correos", {
    token: adminToken,
  });
  assert.equal(listRes.status, 200);
  assert.ok(listRes.data.some((c) => c.id === indMailRes.data.id));
  assert.ok(listRes.data.some((c) => c.id === allMailRes.data.id));

  const emlRes = await api(`/api/notificaciones/correos/${indMailRes.data.id}/eml`, {
    token: adminToken,
  });
  assert.equal(emlRes.status, 200);
  assert.ok(emlRes.headers.get("content-type")?.includes("message/rfc822"));
  assert.ok(emlRes.raw.includes("MIME-Version: 1.0"));

  const forbiddenEml = await api(
    `/api/notificaciones/correos/${indMailRes.data.id}/eml`,
    { token: franToken }
  );
  assert.equal(forbiddenEml.status, 403);

  // Verificar llegada a bandeja interna de fran
  const franInbox = await api<{
    items: Array<{ id: number; titulo: string }>;
  }>("/api/notificaciones/mias", { token: franToken });
  assert.equal(franInbox.status, 200);
  assert.ok(franInbox.data.items.some((i) => i.id === indMailRes.data.notificacionId));
  assert.ok(franInbox.data.items.some((i) => i.id === allMailRes.data.notificacionId));

  // Limpieza de notificaciones y archivos .eml generados por el test
  if (indMailRes.data.notificacionId) {
    await api(`/api/notificaciones/${indMailRes.data.notificacionId}`, {
      method: "DELETE",
      token: adminToken,
    });
  }
  if (allMailRes.data.notificacionId) {
    await api(`/api/notificaciones/${allMailRes.data.notificacionId}`, {
      method: "DELETE",
      token: adminToken,
    });
  }
  for (const filename of [indMailRes.data.archivoEml, allMailRes.data.archivoEml]) {
    if (filename) {
      await fs.unlink(path.join(env.outboxDir, filename)).catch(() => undefined);
    }
  }
});
