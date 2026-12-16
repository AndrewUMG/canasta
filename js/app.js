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
const aNumero = (t) => Number(String(t).replace(",", "."));

/* ---------- Estado ---------- */

function nuevaLista(nombre, items = []) {
  const hoy = new Date().toLocaleDateString("es-GT", { day: "numeric", month: "short" });
  return { id: uid(), nombre: nombre || `Súper ${hoy}`, tienda: "", creada: Date.now(), items };
}

function valido(e) {
  return e && Array.isArray(e.listas) && Array.isArray(e.precios) && Array.isArray(e.propios) &&
    e.listas.every((l) => l && typeof l.id === "string" && typeof l.nombre === "string" && Array.isArray(l.items) &&
      l.items.every((i) => i && typeof i.nombre === "string" && typeof i.unidad === "string" &&
        Number.isFinite(i.cantidad) && Number.isFinite(i.precio || 0))) &&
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
let categoria = "Frecuentes";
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

// Para quien empieza y todavía no tiene historial.
const BASICOS = ["Tomate", "Cebolla", "Huevos", "Frijol negro", "Arroz", "Leche entera",
  "Pan francés", "Tortillas de maíz", "Azúcar", "Aceite vegetal", "Papel higiénico", "Jabón para ropa"];

function productos() {
  const base = CATALOGO.flatMap((c) => c.productos.map(([nombre, unidad]) => ({ nombre, unidad, categoria: c.nombre })));
  return base.concat(estado.propios);
}

function frecuentes(todos) {
  const usos = new Map();
  estado.listas.forEach((l) => l.items.forEach((i) => usos.set(normal(i.nombre), (usos.get(normal(i.nombre)) || 0) + 1)));
  const porNombre = new Map(todos.map((p) => [normal(p.nombre), p]));
  const claves = [...usos].sort((a, b) => b[1] - a[1]).map(([k]) => k).concat(BASICOS.map(normal));
  return [...new Set(claves)].map((k) => porNombre.get(k)).filter(Boolean).slice(0, 12);
}

const enLista = (nombre) => lista().items.find((i) => normal(i.nombre) === normal(nombre));
const historialDe = (nombre, unidad) => estado.precios
  .filter((p) => p.clave === normal(nombre) && p.unidad === unidad)
  .sort((a, b) => b.fecha - a.fecha);

// El precio se compara solo contra la misma unidad (no tiene sentido lb contra kg).
const precioAnterior = (item) => historialDe(item.nombre, item.unidad).find((p) => p.listaId !== lista().id);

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

function comparacion(valor, antes) {
  if (!antes) return { texto: valor ? "Primera vez que lo anotas" : "Escribe el precio que viste", clase: "gris" };
  const base = `antes ${Q(antes.precio)} (${fecha(antes.fecha)}${antes.tienda ? ", " + antes.tienda : ""})`;
  if (!valor) return { texto: "Última vez: " + base.slice(6), clase: "gris" };
  const dif = redondear(valor - antes.precio);
  if (!dif) return { texto: `Igual que antes · ${base}`, clase: "gris" };
  const pct = Math.abs((dif / antes.precio) * 100).toFixed(0);
  return dif > 0
    ? { texto: `▲ Subió ${Q(dif)} (${pct}%) · ${base}`, clase: "sube" }
    : { texto: `▼ Bajó ${Q(-dif)} (${pct}%) · ${base}`, clase: "baja" };
}

/* ---------- Acciones sobre la lista ---------- */

function sumar(p) {
  const existente = enLista(p.nombre);
  if (existente) existente.cantidad = redondear(existente.cantidad + 1);
  else lista().items.push({ id: uid(), nombre: p.nombre, unidad: p.unidad, categoria: p.categoria, cantidad: 1, listo: false, precio: 0 });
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

const sumaDe = (items) => items.reduce((s, i) => s + (i.precio || 0) * i.cantidad, 0);
const total = () => sumaDe(lista().items);

/* ---------- Vistas ---------- */

const TITULOS = { productos: "Agregar", lista: "Comprando", listas: "Mis listas", precios: "Precios" };

function pintar() {
  const actual = lista();
  $("#titulo").textContent = TITULOS[tab];
  $("#kicker").textContent = tab === "precios" ? "Lo que has anotado"
    : tab === "listas" ? `En uso: ${actual.nombre}`
    : [tab === "lista" && actual.tienda, actual.nombre].filter(Boolean).join(" · ");
  $("#compartir").hidden = !(tab === "lista" && actual.items.length);
  document.querySelectorAll(".tabs button").forEach((b) =>
    b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"));
  const posicion = vista.scrollTop;
  ({ productos: vistaProductos, lista: vistaLista, precios: vistaPrecios, listas: vistaListas })[tab]();
  vista.scrollTop = posicion;
  pintarBarra();
}

function pintarBarra() {
  const n = lista().items.length;
  $("#barra").hidden = !(tab === "productos" && n);
  $("#cuenta").textContent = `${n} ${n === 1 ? "producto" : "productos"}`;
}

function ir(destino) {
  tab = destino;
  pintar();
  vista.scrollTop = 0;
}

function vistaProductos() {
  const chips = ["Frecuentes", "Todos", ...CATALOGO.map((c) => c.nombre)].map((n) =>
    `<button type="button" data-cat="${esc(n)}" aria-pressed="${n === categoria}">${esc(n)}</button>`).join("");
  const desplazado = $(".chips")?.scrollLeft || 0;
  vista.innerHTML = `
    <label class="buscador">
      <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
      <input id="buscar" type="search" placeholder="¿Qué necesitas?" aria-label="Buscar producto" autocomplete="off" value="${esc(busqueda)}">
    </label>
    <div class="chips">${chips}</div>
    <div id="resultados"></div>`;
  $(".chips").scrollLeft = desplazado;
  pintarResultados();
}

function pintarResultados() {
  const texto = normal(busqueda);
  const todos = productos();
  const comunes = frecuentes(todos);
  // Al buscar se ignora la categoría elegida.
  const visibles = texto ? todos.filter((p) => normal(p.nombre).includes(texto))
    : categoria === "Frecuentes" ? comunes
    : todos.filter((p) => categoria === "Todos" || p.categoria === categoria);

  const fila = (p) => {
    const item = enLista(p.nombre);
    const unidad = item ? item.unidad : p.unidad;
    const antes = historialDe(p.nombre, unidad)[0];
    const color = Math.max(0, CATALOGO.findIndex((c) => c.nombre === p.categoria)) % 6;
    return `<div class="fila-producto" data-producto="${esc(p.nombre)}">
      <span class="inicial color-${color}" aria-hidden="true">${esc(p.nombre.charAt(0).toUpperCase())}</span>
      <span class="datos"><strong>${esc(p.nombre)}</strong><small>${antes ? `${Q(antes.precio)} / ${esc(unidad)}` : `por ${esc(unidad)}`}</small></span>
      ${item ? `<span class="contador">
          <button type="button" data-accion="restar" aria-label="Quitar uno de ${esc(p.nombre)}">−</button>
          <b>${item.cantidad}</b>
          <button type="button" data-accion="sumar" aria-label="Agregar uno de ${esc(p.nombre)}">+</button>
        </span>`
        : `<button type="button" class="mas" data-accion="sumar" aria-label="Agregar ${esc(p.nombre)}">+</button>`}
    </div>`;
  };

  const seccion = (titulo, items) => `<h2>${esc(titulo)}</h2><div class="tarjeta">${items.map(fila).join("")}</div>`;
  const nuevo = texto && !todos.some((p) => normal(p.nombre) === texto)
    ? `<button type="button" class="boton principal ancho" data-accion="propio">+ Agregar “${esc(busqueda.trim())}”</button>` : "";
  let cuerpo = "";
  if (visibles.length) {
    if (texto) cuerpo = seccion("Resultados", visibles);
    else if (categoria === "Frecuentes") cuerpo = seccion(estado.listas.some((l) => l.items.length) ? "Lo que más compras" : "Para empezar", visibles);
    else cuerpo = porCategoria(visibles).map(([n, items]) => seccion(n, items)).join("");
  } else if (!texto) {
    cuerpo = `<p class="vacio">Aquí no hay productos todavía.<br>Escribe el nombre arriba para agregarlo.</p>`;
  }
  $("#resultados").innerHTML = nuevo + cuerpo;
}

function vistaLista() {
  const actual = lista();
  if (!actual.items.length) {
    vista.innerHTML = `<div class="vacio"><p>Tu lista está vacía.</p>
      <button type="button" class="boton principal" data-accion="ir-productos">Agregar productos</button></div>`;
    return;
  }
  const fila = (i) => `
    <div class="fila-compra${i.listo ? " listo" : ""}" data-id="${esc(i.id)}">
      <button type="button" class="marcar" data-accion="marcar" aria-pressed="${!!i.listo}" aria-label="Comprado: ${esc(i.nombre)}">
        <span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg></span>
      </button>
      <button type="button" class="datos" data-accion="editar">
        <strong>${esc(i.nombre)}</strong>
        <small>${i.cantidad} ${esc(i.unidad)}${i.precio ? " · " + Q(i.precio * i.cantidad) : ""}</small>
      </button>
      <button type="button" class="precio" data-accion="precio" aria-label="Precio de ${esc(i.nombre)}">${i.precio ? Q(i.precio) : "+ precio"}</button>
    </div>`;
  const listos = actual.items.filter((i) => i.listo);
  const sinPrecio = listos.filter((i) => !i.precio).length;
  vista.innerHTML = `
    <section class="resumen">
      <div>
        <p><small>Llevas en la canasta</small><strong>${Q(sumaDe(listos))}</strong></p>
        <p>${listos.length} de ${actual.items.length}${sinPrecio ? `<small>${sinPrecio} sin precio</small>` : ""}</p>
      </div>
      <progress max="${actual.items.length}" value="${listos.length}" aria-label="Avance de la compra"></progress>
    </section>
    <input id="tienda" maxlength="60" placeholder="¿En qué súper o mercado? (opcional)" aria-label="Tienda" value="${esc(actual.tienda)}">
    ${porCategoria(actual.items).map(([n, items]) => `<h2>${esc(n)}</h2><div class="tarjeta">${items.map(fila).join("")}</div>`).join("")}
    <p class="gris centrado">Toca el nombre para cambiar cantidad, unidad o quitarlo.</p>`;
}

function grafica(valores, clase) {
  if (valores.length < 2) return "";
  const min = Math.min(...valores), rango = Math.max(...valores) - min || 1;
  const puntos = valores.map((v, n) => `${3 + (n * 66) / (valores.length - 1)},${26 - ((v - min) / rango) * 20}`).join(" ");
  return `<svg class="grafica ${clase}" viewBox="0 0 72 32" preserveAspectRatio="none" role="img" aria-label="Tendencia del precio"><polyline points="${puntos}"/></svg>`;
}

function vistaPrecios() {
  const grupos = new Map();
  [...estado.precios].sort((a, b) => b.fecha - a.fecha).forEach((p) => {
    const clave = `${p.clave}|${p.unidad}`;
    grupos.set(clave, [...(grupos.get(clave) || []), p]);
  });
  if (!grupos.size) {
    vista.innerHTML = `<p class="vacio">Todavía no hay precios.<br>Anótalos en “Mi lista” mientras compras.</p>`;
    return;
  }
  const difDe = (h) => (h[1] ? redondear(h[0].precio - h[1].precio) : 0);
  const todos = [...grupos.values()].sort((a, b) => a[0].nombre.localeCompare(b[0].nombre, "es"));
  const subieron = todos.filter((h) => difDe(h) > 0).length;
  const bajaron = todos.filter((h) => difDe(h) < 0).length;
  const tarjetas = todos.map((h) => {
    const dif = difDe(h);
    const clase = dif > 0 ? "sube" : dif < 0 ? "baja" : "gris";
    return `<details class="tarjeta historial" data-buscable="${esc(normal(h[0].nombre))}">
      <summary>
        <span class="datos"><strong>${esc(h[0].nombre)}</strong><small>${esc(h[0].unidad)} · ${h.length} ${h.length === 1 ? "compra" : "compras"}</small></span>
        ${grafica(h.map((p) => p.precio).reverse(), clase)}
        <span class="valor"><strong>${Q(h[0].precio)}</strong><small class="${clase}">${dif > 0 ? "▲ " + Q(dif) : dif < 0 ? "▼ " + Q(-dif) : ""}</small></span>
      </summary>
      ${h.map((p) => `<p><span>${fecha(p.fecha)}${p.tienda ? " · " + esc(p.tienda) : ""}</span><strong>${Q(p.precio)}</strong></p>`).join("")}
    </details>`;
  }).join("");
  vista.innerHTML = `
    <div class="cifras">
      <p class="rojo"><strong>${subieron}</strong>${subieron === 1 ? "subió" : "subieron"} de precio</p>
      <p class="verde"><strong>${bajaron}</strong>${bajaron === 1 ? "bajó" : "bajaron"} de precio</p>
    </div>
    <input id="filtrar" type="search" placeholder="Buscar producto…" aria-label="Buscar en precios">
    <div class="pila">${tarjetas}</div>`;
}

function vistaListas() {
  const tarjetas = [...estado.listas].sort((a, b) => b.creada - a.creada).map((l) => {
    const suma = sumaDe(l.items);
    const info = [suma ? Q(suma) : "", `${l.items.length} ${l.items.length === 1 ? "producto" : "productos"}`, l.id === lista().id ? "en uso" : fecha(l.creada), l.tienda].filter(Boolean);
    return `<div class="tarjeta lista" data-lista="${esc(l.id)}">
      <div class="encabezado"><strong>${esc(l.nombre)}</strong>
        <button type="button" data-accion="opciones" aria-label="Más opciones de ${esc(l.nombre)}">⋯</button></div>
      <p class="gris">${esc(info.join(" · "))}</p>
      <div class="acciones">
        <button type="button" class="boton principal" data-accion="repetir">Repetir</button>
        <button type="button" class="boton suave" data-accion="abrir">Abrir</button>
      </div>
    </div>`;
  }).join("");
  vista.innerHTML = `
    <button type="button" class="boton nueva ancho" data-accion="nueva">+ Nueva lista</button>
    <div class="pila">${tarjetas}</div>
    <h2>Respaldo</h2>
    <p class="gris">Tus listas y precios se guardan solo en este teléfono. Descarga un respaldo de vez en cuando.</p>
    <div class="acciones">
      <button type="button" class="boton" data-accion="respaldar">Guardar respaldo</button>
      <button type="button" class="boton" data-accion="restaurar">Restaurar</button>
    </div>
    <input id="archivo" type="file" accept=".json,application/json" hidden>`;
}

/* ---------- Avisos, hojas y diálogos ---------- */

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

// Hoja inferior. Los botones con data-hoja llaman a la función del mismo nombre.
function abrirHoja(html, acciones) {
  dialogo.onkeydown = null;
  dialogo.innerHTML = `<div class="hoja" tabindex="-1" autofocus><span class="asa"></span>${html}</div>`;
  dialogo.onclick = (e) => {
    if (e.target === dialogo) return dialogo.close(); // toque fuera de la hoja
    const boton = e.target.closest("[data-hoja]");
    if (boton) acciones[boton.dataset.hoja]?.(boton);
  };
  if (!dialogo.open) dialogo.showModal();
}

function hojaPrecio(item) {
  let tecleado = item.precio ? String(item.precio) : "";
  const antes = precioAnterior(item);
  const teclas = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"];
  const pintarValor = () => {
    const valor = aNumero(tecleado) || 0;
    const c = comparacion(valor, antes);
    $("#tecleado").textContent = "Q" + (tecleado || "0");
    $("#diferencia").textContent = c.texto;
    $("#diferencia").className = c.clase;
    $("[data-hoja=guardar]").textContent = valor ? "Guardar y marcar comprado" : item.precio ? "Quitar precio" : "Marcar comprado";
  };
  const teclear = (t) => {
    if (t === "⌫") tecleado = tecleado.slice(0, -1);
    else if (t === ".") { if (!tecleado.includes(".")) tecleado = (tecleado || "0") + "."; }
    else if (tecleado.length < 8 && !/\.\d\d$/.test(tecleado)) tecleado = tecleado === "0" ? t : tecleado + t;
    pintarValor();
  };
  const guardarPrecio = () => {
    const valor = aNumero(tecleado) || 0;
    if (valor || !item.precio) item.listo = true;
    item.precio = valor;
    registrarPrecio(item);
    guardar();
    dialogo.close();
    pintar();
  };
  abrirHoja(`
    <div class="encabezado"><h1>${esc(item.nombre)}</h1><span class="gris">por ${esc(item.unidad)}</span></div>
    <output id="tecleado"></output>
    <p id="diferencia" aria-live="polite"></p>
    <div class="teclado">${teclas.map((t) => `<button type="button" data-hoja="tecla" aria-label="${t === "⌫" ? "Borrar" : t}">${t}</button>`).join("")}</div>
    <button type="button" class="boton principal ancho" data-hoja="guardar"></button>`,
  { tecla: (b) => teclear(b.textContent), guardar: guardarPrecio });
  // Teclado físico, para quien use computadora.
  dialogo.onkeydown = (e) => {
    if (/^\d$/.test(e.key)) teclear(e.key);
    else if (e.key === "." || e.key === ",") teclear(".");
    else if (e.key === "Backspace") teclear("⌫");
    else if (e.key === "Enter") { e.preventDefault(); guardarPrecio(); }
  };
  pintarValor();
}

function hojaItem(item) {
  const unidades = [...new Set([...UNIDADES, item.unidad])]
    .map((u) => `<option${u === item.unidad ? " selected" : ""}>${esc(u)}</option>`).join("");
  const leer = () => {
    const n = aNumero($("#cantidad").value);
    return Number.isFinite(n) && n > 0 ? redondear(n) : item.cantidad;
  };
  abrirHoja(`
    <h1>${esc(item.nombre)}</h1>
    <div class="editor">
      <button type="button" data-hoja="menos" aria-label="Menos">−</button>
      <input id="cantidad" inputmode="decimal" value="${item.cantidad}" aria-label="Cantidad">
      <button type="button" data-hoja="mas" aria-label="Más">+</button>
      <select id="unidad" aria-label="Unidad">${unidades}</select>
    </div>
    <button type="button" class="boton principal ancho" data-hoja="listo">Guardar</button>
    <button type="button" class="boton peligro ancho" data-hoja="quitar">Quitar de la lista</button>`,
  {
    menos: () => { const n = redondear(leer() - 1); if (n > 0) $("#cantidad").value = n; },
    mas: () => { $("#cantidad").value = redondear(leer() + 1); },
    listo: () => {
      item.cantidad = leer();
      item.unidad = $("#unidad").value;
      registrarPrecio(item);
      guardar();
      dialogo.close();
      pintar();
    },
    quitar: () => { dialogo.close(); quitar(item); },
  });
}

function hojaCompartir() {
  const cerrarY = (f) => () => { f(); dialogo.close(); };
  abrirHoja(`
    <h1>Llevar mi lista</h1>
    <button type="button" class="opcion principal" data-hoja="pdf"><strong>Enviar PDF por WhatsApp</strong><small>Agrupado por categoría</small></button>
    <button type="button" class="opcion" data-hoja="texto"><strong>Enviar como texto</strong><small>Se lee directo en el chat</small></button>
    <button type="button" class="opcion" data-hoja="descargar"><strong>Descargar PDF</strong><small>Queda guardado en tu teléfono</small></button>
    <button type="button" class="opcion" data-hoja="imprimir"><strong>Imprimir</strong><small>Con casillas para marcar a mano</small></button>`,
  {
    pdf: cerrarY(compartirPDF),
    texto: cerrarY(() => window.open("https://wa.me/?text=" + encodeURIComponent(textoLista()), "_blank", "noopener")),
    descargar: cerrarY(() => crearPDF().save(nombreArchivo())),
    imprimir: () => { dialogo.close(); imprimir(); },
  });
}

function hojaLista(l) {
  abrirHoja(`
    <h1>${esc(l.nombre)}</h1>
    <button type="button" class="boton ancho" data-hoja="renombrar">Cambiar nombre</button>
    <button type="button" class="boton peligro ancho" data-hoja="borrar">Borrar lista</button>`,
  {
    renombrar: () => preguntar("Cambiar nombre", campoNombre(l.nombre), "Guardar", (d) => {
      l.nombre = d.get("nombre").trim() || l.nombre;
      guardar();
      pintar();
    }),
    borrar: () => preguntar("¿Borrar lista?", `<p>Se borrará “${esc(l.nombre)}”. Los precios anotados se conservan.</p>`, "Borrar", () => {
      estado.listas = estado.listas.filter((x) => x !== l);
      lista();
      guardar();
      pintar();
    }),
  });
}

function preguntar(titulo, cuerpo, boton, alAceptar) {
  if (dialogo.open) dialogo.close();
  dialogo.onclick = null;
  dialogo.innerHTML = `<form method="dialog" class="hoja"><span class="asa"></span><h1>${esc(titulo)}</h1>${cuerpo}
    <div class="acciones">
      <button class="boton" value="no" formnovalidate>Cancelar</button>
      <button class="boton principal" value="si">${esc(boton)}</button>
    </div></form>`;
  // Se atiende el envío y no el cierre: el evento close llega tarde y puede repetirse.
  $("form", dialogo).onsubmit = (e) => { if (e.submitter?.value === "si") alAceptar(new FormData(e.target)); };
  // Enter envía el primer botón del formulario (Cancelar); se redirige a Aceptar.
  dialogo.onkeydown = (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); $("[value=si]", dialogo).click(); }
  };
  dialogo.showModal();
}

const campoNombre = (valor) => `<label>Nombre<input name="nombre" maxlength="60" value="${esc(valor)}"></label>`;

function pedirProducto() {
  const nombre = busqueda.trim().slice(0, 60);
  const elegida = CATALOGO.some((c) => c.nombre === categoria) ? categoria : "Otros";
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
    sumar(p);
    busqueda = "";
    pintar();
    avisar(`${p.nombre} agregado`);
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
  guardar();
  ir(destino);
}

document.addEventListener("click", (e) => {
  const boton = e.target.closest("button");
  if (!boton || boton.closest("dialog") || boton.closest("#aviso")) return;
  const { tab: destino, cat, accion } = boton.dataset;
  const item = lista().items.find((i) => i.id === boton.closest("[data-id]")?.dataset.id);
  const otra = estado.listas.find((l) => l.id === boton.closest("[data-lista]")?.dataset.lista);
  const nombre = boton.closest("[data-producto]")?.dataset.producto;

  if (destino) ir(destino);
  else if (cat) { categoria = cat; busqueda = ""; pintar(); }
  else if (accion === "sumar") {
    sumar(productos().find((p) => p.nombre === nombre));
    pintarResultados();
    pintarBarra();
  }
  else if (accion === "restar") {
    const puesto = enLista(nombre);
    if (puesto.cantidad > 1) {
      puesto.cantidad = redondear(puesto.cantidad - 1);
      guardar();
      pintarResultados();
    } else quitar(puesto);
  }
  else if (accion === "marcar") { item.listo = !item.listo; guardar(); pintar(); }
  else if (accion === "precio") hojaPrecio(item);
  else if (accion === "editar") hojaItem(item);
  else if (accion === "compartir") hojaCompartir();
  else if (accion === "propio") pedirProducto();
  else if (accion === "ir-productos") ir("productos");
  else if (accion === "nueva") {
    preguntar("Nueva lista", campoNombre(nuevaLista().nombre), "Crear", (d) => {
      const l = nuevaLista(d.get("nombre").trim());
      estado.listas.push(l);
      abrir(l.id, "productos");
    });
  }
  else if (accion === "opciones") hojaLista(otra);
  else if (accion === "abrir") abrir(otra.id);
  else if (accion === "repetir") {
    const copia = otra.items.map((i) => ({ ...i, id: uid(), listo: false, precio: 0 }));
    const l = nuevaLista("", copia);
    estado.listas.push(l);
    abrir(l.id);
    avisar("Lista copiada: agrega o quita lo que necesites");
  }
  else if (accion === "respaldar") respaldar();
  else if (accion === "restaurar") $("#archivo").click();
});

vista.addEventListener("input", (e) => {
  if (e.target.id === "buscar") {
    busqueda = e.target.value;
    pintarResultados();
  } else if (e.target.id === "filtrar") {
    const texto = normal(e.target.value);
    vista.querySelectorAll("[data-buscable]").forEach((t) => (t.hidden = !t.dataset.buscable.includes(texto)));
  } else if (e.target.id === "tienda") {
    // Se guarda al teclear, sin redibujar, para no perder el foco.
    lista().tienda = e.target.value.trim();
    estado.precios.filter((p) => p.listaId === lista().id).forEach((p) => (p.tienda = lista().tienda));
    $("#kicker").textContent = [lista().tienda, lista().nombre].filter(Boolean).join(" · ");
    guardar();
  }
});

vista.addEventListener("change", (e) => {
  if (e.target.id !== "archivo") return;
  if (e.target.files[0]) restaurar(e.target.files[0]);
  e.target.value = "";
});

window.addEventListener("afterprint", () => $("#impresion")?.remove());

pintar();
guardar();
