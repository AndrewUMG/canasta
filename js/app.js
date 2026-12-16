"use strict";

const CLAVE = "canasta:v1";
const $ = (s, raiz = document) => raiz.querySelector(s);
const vista = $("#vista");
const dialogo = $("#dialogo");

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const normal = (t) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const Q = (n) => "Q" + n.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fecha = (ms) => new Date(ms).toLocaleDateString("es-GT", { day: "numeric", month: "short", year: "numeric" });
const redondear = (n) => Math.round(n * 100) / 100;

/* ---------- Estado ---------- */

function nuevaLista(nombre, items = []) {
  const hoy = new Date().toLocaleDateString("es-GT", { day: "numeric", month: "short" });
  return { id: uid(), nombre: nombre || `Súper ${hoy}`, tienda: "", creada: Date.now(), items };
}

function valido(e) {
  return e && Array.isArray(e.listas) && Array.isArray(e.precios) && Array.isArray(e.propios) &&
    e.listas.every((l) => l && typeof l.id === "string" && typeof l.nombre === "string" && Array.isArray(l.items) &&
      l.items.every((i) => i && typeof i.nombre === "string" && typeof i.unidad === "string" && Number.isFinite(i.cantidad))) &&
    e.precios.every((p) => p && typeof p.clave === "string" && typeof p.nombre === "string" && Number.isFinite(p.precio)) &&
    e.propios.every((p) => p && typeof p.nombre === "string" && typeof p.categoria === "string");
}

function cargar() {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE));
    if (valido(guardado)) return guardado;
  } catch { /* datos dañados: se empieza de cero */ }
  return { listas: [], activa: "", precios: [], propios: [] };
}

const estado = cargar();
let tab = "productos";
let categoria = "Todos";
let busqueda = "";

function lista() {
  let actual = estado.listas.find((l) => l.id === estado.activa);
  if (!actual) {
    actual = estado.listas[0] || nuevaLista();
    if (!estado.listas.length) estado.listas.push(actual);
    estado.activa = actual.id;
  }
  return actual;
}

function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(estado));
  } catch {
    avisar("No se pudo guardar en este navegador");
  }
}

/* ---------- Catálogo y precios ---------- */

function productos() {
  const base = CATALOGO.flatMap((c) => c.productos.map(([nombre, unidad]) => ({ nombre, unidad, categoria: c.nombre })));
  return base.concat(estado.propios);
}

const enLista = (nombre) => lista().items.find((i) => normal(i.nombre) === normal(nombre));

// El precio se compara solo contra la misma unidad (no tiene sentido lb contra kg).
function precioAnterior(item) {
  const actual = lista().id;
  return estado.precios
    .filter((p) => p.clave === normal(item.nombre) && p.unidad === item.unidad && p.listaId !== actual)
    .sort((a, b) => b.fecha - a.fecha)[0];
}

function registrarPrecio(item) {
  const actual = lista();
  const clave = normal(item.nombre);
  const previo = estado.precios.find((p) => p.listaId === actual.id && p.clave === clave);
  estado.precios = estado.precios.filter((p) => p !== previo);
  if (item.precio > 0) {
    estado.precios.push({
      clave, nombre: item.nombre, unidad: item.unidad, precio: item.precio,
      tienda: actual.tienda, listaId: actual.id, fecha: previo ? previo.fecha : Date.now(),
    });
  }
}

function comparacion(item) {
  const antes = precioAnterior(item);
  if (!antes) return "";
  const donde = antes.tienda ? ` en ${esc(antes.tienda)}` : "";
  const base = `Antes ${Q(antes.precio)} (${fecha(antes.fecha)}${donde})`;
  if (!(item.precio > 0)) return `<span class="gris">${base}</span>`;
  const dif = redondear(item.precio - antes.precio);
  if (!dif) return `<span class="gris">= Igual que antes · ${base}</span>`;
  const pct = Math.abs((dif / antes.precio) * 100).toFixed(0);
  return dif > 0
    ? `<span class="sube">▲ Subió ${Q(dif)} (${pct}%)</span> <span class="gris">· ${base}</span>`
    : `<span class="baja">▼ Bajó ${Q(-dif)} (${pct}%)</span> <span class="gris">· ${base}</span>`;
}

/* ---------- Acciones sobre la lista ---------- */

function agregar(p) {
  const existente = enLista(p.nombre);
  if (existente) {
    existente.cantidad = redondear(existente.cantidad + 1);
    avisar(`${p.nombre}: ${existente.cantidad} ${existente.unidad}`);
  } else {
    lista().items.push({ id: uid(), nombre: p.nombre, unidad: p.unidad, categoria: p.categoria, cantidad: 1, listo: false, precio: 0 });
    avisar(`${p.nombre} agregado`);
  }
  guardar();
}

function quitar(item) {
  const actual = lista();
  const posicion = actual.items.indexOf(item);
  const respaldo = estado.precios.slice();
  actual.items.splice(posicion, 1);
  registrarPrecio({ ...item, precio: 0 });
  guardar();
  pintar();
  avisar(`${item.nombre} quitado`, "Deshacer", () => {
    actual.items.splice(posicion, 0, item);
    estado.precios = respaldo;
    guardar();
    pintar();
  });
}

function porCategoria(items) {
  const orden = CATALOGO.map((c) => c.nombre);
  const posicion = (n) => (orden.indexOf(n) + 1 || orden.length + 1);
  const grupos = new Map();
  [...items].sort((a, b) => posicion(a.categoria) - posicion(b.categoria))
    .forEach((i) => grupos.set(i.categoria, [...(grupos.get(i.categoria) || []), i]));
  return [...grupos];
}

const total = () => lista().items.reduce((s, i) => s + (i.precio || 0) * i.cantidad, 0);

/* ---------- Vistas ---------- */

function pintar() {
  $("#lista-actual").textContent = lista().nombre + " ▾";
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  pintarContador();
  ({ productos: vistaProductos, lista: vistaLista, precios: vistaPrecios, listas: vistaListas })[tab]();
}

function pintarContador() {
  $("#contador").textContent = lista().items.filter((i) => !i.listo).length || "";
}

function vistaProductos() {
  const chips = ["Todos", ...CATALOGO.map((c) => c.nombre)].map((n) => {
    const emoji = CATALOGO.find((c) => c.nombre === n)?.emoji || "✨";
    return `<button type="button" data-cat="${esc(n)}" aria-pressed="${n === categoria}">${emoji} ${esc(n)}</button>`;
  }).join("");
  vista.innerHTML = `
    <div class="buscador">
      <input id="buscar" type="search" placeholder="Buscar o escribir un producto…" aria-label="Buscar producto" autocomplete="off" value="${esc(busqueda)}">
    </div>
    <div class="chips">${chips}</div>
    <div id="resultados"></div>`;
  pintarResultados();
}

function pintarResultados() {
  const texto = normal(busqueda);
  const todos = productos();
  // Al buscar se ignora la categoría elegida.
  const visibles = todos.filter((p) => texto ? normal(p.nombre).includes(texto) : categoria === "Todos" || p.categoria === categoria);
  const tarjeta = (p) => {
    const item = enLista(p.nombre);
    return `<button type="button" class="producto${item ? " en-lista" : ""}" data-producto="${esc(p.nombre)}">
      <span>${esc(p.nombre)}</span>
      <small>${item ? `✓ ${item.cantidad} ${esc(item.unidad)}` : `+ ${esc(p.unidad)}`}</small></button>`;
  };
  const nuevo = texto && !todos.some((p) => normal(p.nombre) === texto)
    ? `<button type="button" class="boton principal ancho" data-accion="propio">+ Agregar “${esc(busqueda.trim())}”</button>` : "";
  const grupos = porCategoria(visibles).map(([nombre, items]) =>
    `<h2>${esc(nombre)}</h2><div class="rejilla">${items.map(tarjeta).join("")}</div>`).join("");
  $("#resultados").innerHTML = nuevo + (grupos || (texto ? "" :
    `<p class="vacio">Aquí no hay productos todavía.<br>Escribe el nombre arriba para agregarlo.</p>`));
}

function vistaLista() {
  const actual = lista();
  if (!actual.items.length) {
    vista.innerHTML = `<div class="vacio"><p>Tu lista está vacía.</p>
      <button type="button" class="boton principal" data-accion="ir-productos">Agregar productos</button></div>`;
    return;
  }
  const opciones = (u) => [...new Set([...UNIDADES, u])]
    .map((x) => `<option${x === u ? " selected" : ""}>${esc(x)}</option>`).join("");
  const fila = (i) => `
    <div class="item${i.listo ? " listo" : ""}" data-id="${esc(i.id)}">
      <div class="fila">
        <input type="checkbox" class="check" data-campo="listo" ${i.listo ? "checked" : ""} aria-label="Comprado: ${esc(i.nombre)}">
        <span class="nombre">${esc(i.nombre)}</span>
        <button type="button" class="icono" data-accion="quitar" aria-label="Quitar ${esc(i.nombre)}">✕</button>
      </div>
      <div class="controles">
        <button type="button" class="icono" data-accion="menos" aria-label="Menos">−</button>
        <input data-campo="cantidad" inputmode="decimal" value="${i.cantidad}" aria-label="Cantidad">
        <button type="button" class="icono" data-accion="mas" aria-label="Más">+</button>
        <select data-campo="unidad" aria-label="Unidad">${opciones(i.unidad)}</select>
      </div>
      <div class="precio">
        <label for="p-${esc(i.id)}">Precio Q por ${esc(i.unidad)}</label>
        <input id="p-${esc(i.id)}" data-campo="precio" inputmode="decimal" placeholder="0.00" value="${i.precio || ""}">
      </div>
      <div class="comparacion">${comparacion(i)}</div>
    </div>`;
  vista.innerHTML = `
    <div class="resumen" id="resumen"></div>
    <input data-campo="tienda" placeholder="¿En qué súper o mercado? (opcional)" aria-label="Tienda" value="${esc(actual.tienda)}">
    ${porCategoria(actual.items).map(([n, items]) => `<h2>${esc(n)}</h2>${items.map(fila).join("")}`).join("")}
    <div class="acciones">
      <button type="button" class="boton principal ancho" data-accion="enviar-pdf">📤 Compartir PDF</button>
      <button type="button" class="boton" data-accion="whatsapp">💬 WhatsApp (texto)</button>
      <button type="button" class="boton" data-accion="descargar">⬇️ Descargar PDF</button>
      <button type="button" class="boton ancho" data-accion="imprimir">🖨️ Imprimir</button>
    </div>`;
  pintarResumen();
}

function pintarResumen() {
  const items = lista().items;
  const listos = items.filter((i) => i.listo).length;
  const sinPrecio = items.filter((i) => !i.precio).length;
  const suma = total();
  $("#resumen").innerHTML = `<span><strong>${listos} de ${items.length}</strong> comprados</span>
    <span>${suma ? `Total: <strong>${Q(suma)}</strong>${sinPrecio ? ` <small>(${sinPrecio} sin precio)</small>` : ""}` : "Anota precios para ver el total"}</span>`;
}

function vistaPrecios() {
  const grupos = new Map();
  [...estado.precios].sort((a, b) => b.fecha - a.fecha).forEach((p) => {
    const clave = `${p.clave}|${p.unidad}`;
    grupos.set(clave, [...(grupos.get(clave) || []), p]);
  });
  const tarjetas = [...grupos.values()].sort((a, b) => a[0].nombre.localeCompare(b[0].nombre, "es")).map((h) => `
    <div class="item" data-buscable="${esc(normal(h[0].nombre))}">
      <div class="fila"><span class="nombre">${esc(h[0].nombre)}</span><span class="gris">por ${esc(h[0].unidad)}</span></div>
      ${h.map((p, n) => {
        const anterior = h[n + 1];
        const dif = anterior ? redondear(p.precio - anterior.precio) : 0;
        const marca = dif > 0 ? `<span class="sube">▲ ${Q(dif)}</span>` : dif < 0 ? `<span class="baja">▼ ${Q(-dif)}</span>` : "";
        return `<div class="fila"><span class="gris" style="flex:1">${fecha(p.fecha)}${p.tienda ? " · " + esc(p.tienda) : ""}</span>${marca}<strong>${Q(p.precio)}</strong></div>`;
      }).join("")}
    </div>`).join("");
  vista.innerHTML = `<h1>Historial de precios</h1>` + (tarjetas
    ? `<input id="filtrar" type="search" placeholder="Buscar producto…" aria-label="Buscar en precios"><h2>Lo que has anotado</h2>${tarjetas}`
    : `<p class="vacio">Todavía no hay precios.<br>Anótalos en “Mi lista” mientras compras.</p>`);
}

function vistaListas() {
  const tarjetas = [...estado.listas].sort((a, b) => b.creada - a.creada).map((l) => `
    <div class="item" data-lista="${esc(l.id)}">
      <div class="fila"><span class="nombre">${esc(l.nombre)}</span>${l.id === lista().id ? `<span class="baja">En uso</span>` : ""}</div>
      <p class="gris">${l.items.length} productos · ${fecha(l.creada)}${l.tienda ? " · " + esc(l.tienda) : ""}</p>
      <div class="acciones" style="margin:0">
        <button type="button" class="boton principal" data-accion="abrir">Abrir</button>
        <button type="button" class="boton" data-accion="repetir">Repetir</button>
        <button type="button" class="boton" data-accion="renombrar">Cambiar nombre</button>
        <button type="button" class="boton peligro" data-accion="borrar">Borrar</button>
      </div>
    </div>`).join("");
  vista.innerHTML = `<h1>Mis listas</h1>
    <button type="button" class="boton principal ancho" data-accion="nueva">+ Nueva lista</button>
    <h2>Guardadas</h2>${tarjetas}
    <h2>Respaldo</h2>
    <p class="gris">Tus listas y precios se guardan solo en este teléfono. Descarga un respaldo de vez en cuando.</p>
    <div class="acciones" style="margin-top:0">
      <button type="button" class="boton" data-accion="respaldar">Guardar respaldo</button>
      <button type="button" class="boton" data-accion="restaurar">Restaurar</button>
    </div>
    <input id="archivo" type="file" accept=".json,application/json" hidden>`;
}

/* ---------- Avisos y diálogos ---------- */

let reloj;
function avisar(texto, accion, alPulsar) {
  const aviso = $("#aviso");
  aviso.textContent = texto;
  if (accion) {
    const boton = document.createElement("button");
    boton.textContent = accion;
    boton.onclick = () => { aviso.classList.remove("visible"); alPulsar(); };
    aviso.append(boton);
  }
  aviso.classList.add("visible");
  clearTimeout(reloj);
  reloj = setTimeout(() => aviso.classList.remove("visible"), accion ? 6000 : 1800);
}

function preguntar(titulo, cuerpo, boton, alAceptar) {
  dialogo.innerHTML = `<form method="dialog"><h1>${esc(titulo)}</h1>${cuerpo}
    <div class="acciones">
      <button class="boton" value="no" formnovalidate>Cancelar</button>
      <button class="boton principal" value="si">${esc(boton)}</button>
    </div></form>`;
  dialogo.returnValue = "";
  dialogo.onclose = () => { if (dialogo.returnValue === "si") alAceptar(new FormData($("form", dialogo))); };
  // Enter envía el primer botón del formulario (Cancelar); se redirige a Aceptar.
  $("form", dialogo).onkeydown = (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); $("[value=si]", dialogo).click(); }
  };
  dialogo.showModal();
}

const campoNombre = (valor) => `<label>Nombre<input name="nombre" maxlength="60" value="${esc(valor)}"></label>`;

function pedirProducto() {
  const nombre = busqueda.trim().slice(0, 60);
  const elegida = categoria === "Todos" ? "Otros" : categoria;
  preguntar("Nuevo producto", `${campoNombre(nombre)}
    <label>Categoría<select name="categoria">${CATALOGO.map((c) => `<option${c.nombre === elegida ? " selected" : ""}>${esc(c.nombre)}</option>`).join("")}</select></label>
    <label>Unidad<select name="unidad">${UNIDADES.map((u) => `<option>${u}</option>`).join("")}</select></label>`,
  "Agregar", (datos) => {
    const limpio = datos.get("nombre").trim();
    if (!limpio) return;
    let p = productos().find((x) => normal(x.nombre) === normal(limpio));
    if (!p) {
      p = { nombre: limpio, categoria: datos.get("categoria"), unidad: datos.get("unidad") };
      estado.propios.push(p);
    }
    agregar(p);
    busqueda = "";
    pintar();
  });
}

/* ---------- Exportar ---------- */

function textoLista() {
  const grupos = porCategoria(lista().items).map(([n, items]) =>
    `*${n}*\n` + items.map((i) => `${i.listo ? "✅" : "▫️"} ${i.cantidad} ${i.unidad} - ${i.nombre}`).join("\n"));
  return `🛒 *${lista().nombre}*\n\n${grupos.join("\n\n")}`;
}

function crearPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  // La fuente estándar del PDF no tiene emojis ni otros alfabetos.
  const limpio = (t) => String(t).replace(/[^\x20-\x7E\xA0-\xFF]/g, "").trim();
  const margen = 16;
  let y = 20;
  const salto = (alto) => { if (y + alto > 265) { doc.addPage(); y = 20; } };
  const escribir = (texto, x, ancho, tam, estilo = "normal") => {
    doc.setFont("helvetica", estilo).setFontSize(tam);
    const lineas = doc.splitTextToSize(limpio(texto), ancho);
    salto(lineas.length * tam * 0.45);
    doc.text(lineas, x, y);
    return lineas.length * tam * 0.45;
  };
  y += escribir(lista().nombre, margen, 180, 18, "bold") + 1;
  y += escribir([fecha(lista().creada), lista().tienda].filter(Boolean).join(" · "), margen, 180, 10) + 4;
  porCategoria(lista().items).forEach(([nombre, items]) => {
    salto(16);
    y += escribir(nombre.toUpperCase(), margen, 180, 11, "bold") + 2;
    items.forEach((i) => {
      salto(12);
      doc.rect(margen, y - 3.5, 4, 4);
      if (i.listo) doc.line(margen, y - 1.5, margen + 1.5, y + 0.5).line(margen + 1.5, y + 0.5, margen + 4, y - 3.5);
      doc.setFont("helvetica", "normal").setFontSize(11);
      if (i.precio) doc.text(Q(i.precio * i.cantidad), 200, y, { align: "right" });
      else doc.text("Q______", 200, y, { align: "right" });
      y += escribir(`${i.cantidad} ${i.unidad}  -  ${i.nombre}`, margen + 7, 140, 11) + 2.5;
    });
    y += 3;
  });
  salto(10);
  y += escribir(total() ? `Total anotado: ${Q(total())}` : "Total: Q__________", margen, 180, 12, "bold");
  return doc;
}

const nombreArchivo = () => (normal(lista().nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lista") + ".pdf";

async function compartirPDF() {
  const doc = crearPDF();
  const archivo = new File([doc.output("blob")], nombreArchivo(), { type: "application/pdf" });
  if (navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: lista().nombre });
      return;
    } catch (e) {
      if (e.name === "AbortError") return; // la persona cerró el menú
    }
  }
  doc.save(nombreArchivo());
  avisar("PDF descargado: adjúntalo en WhatsApp");
}

function imprimir() {
  const hoja = document.createElement("div");
  hoja.id = "impresion";
  hoja.innerHTML = `<h1>${esc(lista().nombre)}</h1><p>${esc(lista().tienda)}</p>` +
    porCategoria(lista().items).map(([n, items]) => `<h2>${esc(n)}</h2><ul>${items.map((i) =>
      `<li>${i.listo ? "☑" : "☐"} ${i.cantidad} ${esc(i.unidad)} - ${esc(i.nombre)} <span>${i.precio ? Q(i.precio * i.cantidad) : "Q______"}</span></li>`).join("")}</ul>`).join("") +
    `<p><strong>Total: ${total() ? Q(total()) : "Q__________"}</strong></p>`;
  $("#impresion")?.remove();
  document.body.append(hoja);
  window.print();
}

function respaldar() {
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(new Blob([JSON.stringify(estado)], { type: "application/json" }));
  enlace.download = `canasta-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 1000);
}

async function restaurar(archivo) {
  let datos;
  try { datos = JSON.parse(await archivo.text()); } catch { datos = null; }
  if (!valido(datos)) return avisar("Ese archivo no es un respaldo de Canasta");
  preguntar("¿Restaurar respaldo?", "<p>Reemplaza las listas y precios que hay en este teléfono.</p>", "Restaurar", () => {
    Object.assign(estado, datos);
    guardar();
    pintar();
    avisar("Respaldo restaurado");
  });
}

/* ---------- Eventos ---------- */

function abrir(id, destino = "lista") {
  estado.activa = id;
  tab = destino;
  guardar();
  pintar();
  window.scrollTo(0, 0);
}

document.addEventListener("click", (e) => {
  const boton = e.target.closest("button");
  if (!boton || boton.closest("dialog")) return;
  const { tab: destino, cat, producto, accion } = boton.dataset;
  const item = lista().items.find((i) => i.id === boton.closest("[data-id]")?.dataset.id);
  const otra = estado.listas.find((l) => l.id === boton.closest("[data-lista]")?.dataset.lista);

  if (boton.id === "lista-actual") { tab = "listas"; pintar(); }
  else if (destino) { tab = destino; pintar(); window.scrollTo(0, 0); }
  else if (cat) {
    categoria = cat;
    busqueda = "";
    const desplazado = $(".chips").scrollLeft;
    pintar();
    $(".chips").scrollLeft = desplazado;
  }
  else if (producto) {
    agregar(productos().find((p) => p.nombre === producto));
    pintarResultados();
    pintarContador();
  }
  else if (accion === "propio") pedirProducto();
  else if (accion === "ir-productos") { tab = "productos"; pintar(); }
  else if (accion === "quitar") quitar(item);
  else if (accion === "mas" || accion === "menos") {
    const nueva = redondear(item.cantidad + (accion === "mas" ? 1 : -1));
    if (nueva > 0) item.cantidad = nueva;
    boton.parentElement.querySelector("input").value = item.cantidad;
    guardar();
    pintarResumen();
  }
  else if (accion === "enviar-pdf") compartirPDF();
  else if (accion === "descargar") crearPDF().save(nombreArchivo());
  else if (accion === "whatsapp") window.open("https://wa.me/?text=" + encodeURIComponent(textoLista()), "_blank", "noopener");
  else if (accion === "imprimir") imprimir();
  else if (accion === "nueva") {
    preguntar("Nueva lista", campoNombre(nuevaLista().nombre), "Crear", (d) => {
      const l = nuevaLista(d.get("nombre").trim());
      estado.listas.push(l);
      abrir(l.id, "productos");
    });
  }
  else if (accion === "abrir") abrir(otra.id);
  else if (accion === "repetir") {
    const copia = otra.items.map((i) => ({ ...i, id: uid(), listo: false, precio: 0 }));
    const l = nuevaLista("", copia);
    estado.listas.push(l);
    abrir(l.id);
    avisar("Lista copiada: agrega o quita lo que necesites");
  }
  else if (accion === "renombrar") {
    preguntar("Cambiar nombre", campoNombre(otra.nombre), "Guardar", (d) => {
      otra.nombre = d.get("nombre").trim() || otra.nombre;
      guardar();
      pintar();
    });
  }
  else if (accion === "borrar") {
    preguntar("¿Borrar lista?", `<p>Se borrará “${esc(otra.nombre)}”. Los precios anotados se conservan.</p>`, "Borrar", () => {
      estado.listas = estado.listas.filter((l) => l !== otra);
      lista();
      guardar();
      pintar();
    });
  }
  else if (accion === "respaldar") respaldar();
  else if (accion === "restaurar") $("#archivo").click();
});

vista.addEventListener("input", (e) => {
  if (e.target.id === "buscar") {
    busqueda = e.target.value;
    pintarResultados();
    return;
  }
  if (e.target.id === "filtrar") {
    const texto = normal(e.target.value);
    vista.querySelectorAll("[data-buscable]").forEach((t) => (t.hidden = !t.dataset.buscable.includes(texto)));
    return;
  }
  // Precio y tienda se guardan al teclear, sin redibujar, para no perder el foco.
  const campo = e.target.dataset.campo;
  if (campo === "tienda") {
    lista().tienda = e.target.value.trim().slice(0, 60);
    estado.precios.filter((p) => p.listaId === lista().id).forEach((p) => (p.tienda = lista().tienda));
    guardar();
  }
  if (campo === "precio") {
    const tarjeta = e.target.closest("[data-id]");
    const item = lista().items.find((i) => i.id === tarjeta.dataset.id);
    const valor = Number(e.target.value.replace(",", "."));
    item.precio = Number.isFinite(valor) && valor > 0 ? valor : 0;
    registrarPrecio(item);
    $(".comparacion", tarjeta).innerHTML = comparacion(item);
    pintarResumen();
    guardar();
  }
});

vista.addEventListener("change", (e) => {
  if (e.target.id === "archivo") {
    if (e.target.files[0]) restaurar(e.target.files[0]);
    e.target.value = "";
    return;
  }
  const tarjeta = e.target.closest("[data-id]");
  if (!tarjeta) return;
  const item = lista().items.find((i) => i.id === tarjeta.dataset.id);
  const campo = e.target.dataset.campo;
  if (campo === "listo") {
    item.listo = e.target.checked;
    tarjeta.classList.toggle("listo", item.listo);
    pintarContador();
  } else if (campo === "cantidad") {
    const valor = Number(e.target.value.replace(",", "."));
    if (Number.isFinite(valor) && valor > 0) item.cantidad = redondear(valor);
    e.target.value = item.cantidad;
  } else if (campo === "unidad") {
    item.unidad = e.target.value;
    registrarPrecio(item);
    $(`label[for="p-${item.id}"]`, tarjeta).textContent = `Precio Q por ${item.unidad}`;
    $(".comparacion", tarjeta).innerHTML = comparacion(item);
  }
  guardar();
  pintarResumen();
});

window.addEventListener("afterprint", () => $("#impresion")?.remove());

pintar();
guardar();
