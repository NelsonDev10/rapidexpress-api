const $ = (s) => document.querySelector(s);
const API = '/api';

const DEPARTAMENTOS = [
  'Ahuachapán', 'Santa Ana', 'Sonsonate', 'Chalatenango', 'La Libertad', 'San Salvador', 'Cuscatlán',
  'La Paz', 'Cabañas', 'San Vicente', 'Usulután', 'San Miguel', 'Morazán', 'La Unión'
];

// ---------- Utilidades ----------

// Hace una petición a la API y devuelve el JSON; si hay error, lanza un mensaje claro
async function api(ruta, opciones = {}) {
  const r = await fetch(API + ruta, { headers: { 'Content-Type': 'application/json' }, ...opciones });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(datos.error || 'Error en la petición');
  return datos;
}

// Evita que texto con símbolos como < o > rompa la página
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Muestra un aviso arriba (verde si todo salió bien, rojo si hubo error)
let temporizador;
function avisar(texto, esError = false) {
  const m = $('#mensaje');
  m.textContent = texto;
  m.className = 'mensaje ' + (esError ? 'error' : 'ok');
  clearTimeout(temporizador);
  temporizador = setTimeout(() => (m.className = 'mensaje oculto'), 4500);
}

// Genera un campo del formulario: un <select> si trae "op" (opciones), o un <input> si no
async function campoHTML(c) {
  if (c.op) {
    const opciones = typeof c.op === 'function' ? await c.op() : c.op;
    const html = opciones.map((o) => {
      const [valor, texto] = Array.isArray(o) ? o : [o, o];
      return `<option value="${esc(valor)}">${esc(texto)}</option>`;
    }).join('');
    return `<label>${c.l}<select name="${c.n}">${html}</select></label>`;
  }
  const extra = c.t === 'number' ? 'step="0.01" min="0"' : '';
  return `<label>${c.l}<input name="${c.n}" type="${c.t || 'text'}" ${extra}></label>`;
}

// ---------- Definición de los 3 CRUD ----------
const dirCampos = [
  { n: 'departamento', l: 'Departamento', op: DEPARTAMENTOS },
  { n: 'municipio', l: 'Municipio' },
  { n: 'colonia', l: 'Colonia' },
  { n: 'detalle', l: 'Detalle de dirección' }
];
const aDireccion = (v) => ({ departamento: v.departamento, municipio: v.municipio, colonia: v.colonia, detalle: v.detalle });

// Cada entidad dice: qué campos tiene el formulario, qué columnas muestra la tabla,
// y cómo convertir entre el formulario y el documento de MongoDB (aDoc y aForm)
const ENTIDADES = {
  clientes: {
    titulo: 'Clientes',
    campos: [
      { n: 'nombre_completo', l: 'Nombre completo' },
      { n: 'dui', l: 'DUI (00000000-0)' },
      { n: 'telefono', l: 'Teléfono' },
      { n: 'correo', l: 'Correo', t: 'email' },
      ...dirCampos
    ],
    cabeceras: ['Nombre', 'DUI', 'Teléfono', 'Correo', 'Ubicación'],
    fila: (c) => [c.nombre_completo, c.dui, c.telefono, c.correo, `${c.direccion.departamento} / ${c.direccion.municipio}`],
    aDoc: (v) => ({ nombre_completo: v.nombre_completo, dui: v.dui, telefono: v.telefono, correo: v.correo, direccion: aDireccion(v) }),
    aForm: (c) => ({ ...c, ...c.direccion })
  },

  repartidores: {
    titulo: 'Repartidores',
    campos: [
      { n: 'nombre', l: 'Nombre' },
      { n: 'licencia', l: 'Licencia' },
      { n: 'telefono', l: 'Teléfono' },
      { n: 'activo', l: 'Disponibilidad', op: [['true', 'Activo'], ['false', 'Inactivo']] },
      { n: 'zonas', l: 'Zonas (Departamento: municipio, municipio; Otro depto: ...)' }
    ],
    cabeceras: ['Nombre', 'Licencia', 'Teléfono', 'Activo', 'Zonas asignadas'],
    fila: (r) => [r.nombre, r.licencia, r.telefono, r.activo ? 'Sí' : 'No',
      r.zonas_asignadas.map((z) => `${z.departamento}: ${z.municipios.join(', ')}`).join(' | ')],
    aDoc: (v) => ({
      nombre: v.nombre, licencia: v.licencia, telefono: v.telefono, activo: v.activo === 'true',
      zonas_asignadas: v.zonas.split(';').map((z) => z.trim()).filter(Boolean).map((z) => {
        const [dep, muns = ''] = z.split(':');
        return { departamento: dep.trim(), municipios: muns.split(',').map((m) => m.trim()).filter(Boolean) };
      })
    }),
    aForm: (r) => ({
      ...r, activo: String(r.activo),
      zonas: r.zonas_asignadas.map((z) => `${z.departamento}: ${z.municipios.join(', ')}`).join('; ')
    })
  },

  envios: {
    titulo: 'Envíos',
    campos: [
      { n: 'id_cliente', l: 'Cliente', op: async () => (await api('/clientes')).map((c) => [c._id, c.nombre_completo]) },
      { n: 'id_repartidor', l: 'Repartidor', op: async () => [['', 'Sin asignar'], ...(await api('/repartidores')).map((r) => [r._id, r.nombre])] },
      { n: 'codigo_rastreo', l: 'Código de rastreo' },
      { n: 'peso_kg', l: 'Peso (kg)', t: 'number' },
      { n: 'costo', l: 'Costo ($)', t: 'number' },
      { n: 'estado', l: 'Estado', op: ['pendiente', 'en ruta', 'entregado', 'devuelto'] },
      ...dirCampos.map((c) => (c.n === 'departamento' ? { ...c, l: 'Departamento de destino' } : c))
    ],
    cabeceras: ['Rastreo', 'Cliente', 'Estado', 'Destino', 'Peso', 'Costo'],
    fila: (e) => [e.codigo_rastreo, e.cliente_nombre, e.estado,
      `${e.direccion_destino.departamento} / ${e.direccion_destino.municipio}`, `${e.peso_kg} kg`, '$' + Number(e.costo).toFixed(2)],
    aDoc: (v) => ({
      id_cliente: v.id_cliente, id_repartidor: v.id_repartidor || null, codigo_rastreo: v.codigo_rastreo,
      peso_kg: Number(v.peso_kg), costo: Number(v.costo), estado: v.estado, direccion_destino: aDireccion(v)
    }),
    aForm: (e) => ({ ...e, id_repartidor: e.id_repartidor ?? '', ...e.direccion_destino })
  }
};

// ---------- Vista CRUD genérica (sirve para las 3 entidades) ----------
async function vistaCrud(clave) {
  const E = ENTIDADES[clave];
  let editandoId = null; // si tiene un id, el formulario está editando; si es null, está creando
  let docs = [];

  $('#vista').innerHTML = `
    <h2>${E.titulo}</h2>
    <form id="form" class="form"></form>
    <div class="tabla-wrap"><table id="tabla"></table></div>`;

  const form = $('#form');
  const campos = await Promise.all(E.campos.map(campoHTML));
  form.innerHTML = campos.join('') + `
    <div class="acciones">
      <button type="submit" id="btn-guardar">Guardar</button>
      <button type="button" id="btn-cancelar" class="secundario oculto">Cancelar edición</button>
    </div>`;

  // Dibuja la tabla con los datos que tenemos en "docs"
  const pintar = () => {
    const filas = docs.map((d) => `
      <tr>${E.fila(d).map((c) => `<td>${esc(c)}</td>`).join('')}
        <td class="acciones-fila">
          <button class="secundario" data-editar="${d._id}">Editar</button>
          <button class="peligro" data-borrar="${d._id}">Eliminar</button>
        </td>
      </tr>`).join('');
    $('#tabla').innerHTML = `
      <thead><tr>${E.cabeceras.map((h) => `<th>${h}</th>`).join('')}<th>Acciones</th></tr></thead>
      <tbody>${filas || `<tr><td colspan="${E.cabeceras.length + 1}" class="vacio">Aún no hay registros.</td></tr>`}</tbody>`;
  };

  // Pide los datos a la API y vuelve a dibujar la tabla
  const cargar = async () => {
    try { docs = await api('/' + clave); pintar(); } catch (e) { avisar(e.message, true); }
  };

  const salirDeEdicion = () => {
    editandoId = null;
    form.reset();
    $('#btn-cancelar').classList.add('oculto');
    $('#btn-guardar').textContent = 'Guardar';
  };

  // Al enviar el formulario: crear (POST) o actualizar (PUT)
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const cuerpo = JSON.stringify(E.aDoc(Object.fromEntries(new FormData(form))));
    try {
      if (editandoId) {
        await api(`/${clave}/${editandoId}`, { method: 'PUT', body: cuerpo });
        avisar('Registro actualizado');
      } else {
        await api('/' + clave, { method: 'POST', body: cuerpo });
        avisar('Registro creado');
      }
      salirDeEdicion();
      await cargar();
    } catch (e) { avisar(e.message, true); }
  });

  $('#btn-cancelar').addEventListener('click', salirDeEdicion);

  // Clic en los botones Editar y Eliminar de la tabla
  $('#tabla').addEventListener('click', async (ev) => {
    const { editar, borrar } = ev.target.dataset;
    if (editar) {
      const valores = E.aForm(docs.find((d) => d._id === editar));
      E.campos.forEach((c) => { form.elements[c.n].value = valores[c.n] ?? ''; });
      editandoId = editar;
      $('#btn-guardar').textContent = 'Guardar cambios';
      $('#btn-cancelar').classList.remove('oculto');
      form.scrollIntoView({ behavior: 'smooth' });
    }
    if (borrar && confirm('¿Eliminar este registro? Esta acción no se puede deshacer.')) {
      try {
        await api(`/${clave}/${borrar}`, { method: 'DELETE' });
        avisar('Registro eliminado');
        await cargar();
      } catch (e) { avisar(e.message, true); }
    }
  });

  await cargar();
}

// ---------- Vista de búsquedas ----------

// Da formato a los valores de las tablas de resultados (fechas y dinero)
function formatear(clave, valor) {
  if (valor === null || valor === undefined) return '';
  if (clave.startsWith('fecha')) return new Date(valor).toLocaleDateString('es-SV');
  if (typeof valor === 'number' && /costo|monto/.test(clave)) return '$' + valor.toFixed(2);
  return valor;
}

// Dibuja una tabla con cualquier lista de resultados (usa los nombres de los campos como columnas)
function tablaGenerica(filas) {
  if (!filas.length) return '<p class="vacio">No hay resultados con esos filtros.</p>';
  const cols = Object.keys(filas[0]);
  const cabecera = cols.map((c) => `<th>${esc(c.replaceAll('_', ' '))}</th>`).join('');
  const cuerpo = filas.map((f) => `<tr>${cols.map((c) => `<td>${esc(formatear(c, f[c]))}</td>`).join('')}</tr>`).join('');
  return `<div class="tabla-wrap"><table><thead><tr>${cabecera}</tr></thead><tbody>${cuerpo}</tbody></table></div>`;
}

// Agrega la opción "Todos" al inicio de una lista de opciones
const todos = (lista) => [['', 'Todos'], ...lista.map((x) => (Array.isArray(x) ? x : [x, x]))];

// Las 5 búsquedas: título, ruta de la API y los filtros de cada una
const BUSQUEDAS = [
  {
    titulo: 'Envíos pendientes o en ruta', ruta: '/busquedas/envios-activos',
    filtros: [
      { n: 'estado', l: 'Estado', op: [['', 'Pendientes y en ruta'], ['pendiente', 'Pendiente'], ['en ruta', 'En ruta']] },
      { n: 'departamento', l: 'Departamento de destino', op: todos(DEPARTAMENTOS) },
      { n: 'costo_min', l: 'Costo mínimo ($)', t: 'number' },
      { n: 'costo_max', l: 'Costo máximo ($)', t: 'number' }
    ]
  },
  {
    titulo: 'Repartidores disponibles por zona', ruta: '/busquedas/repartidores-disponibles',
    filtros: [
      { n: 'disponible', l: 'Disponibilidad', op: [['true', 'Disponibles'], ['false', 'No disponibles']] },
      { n: 'departamento', l: 'Departamento', op: todos(DEPARTAMENTOS) },
      { n: 'municipio', l: 'Municipio' }
    ]
  },
  {
    titulo: 'Pagos que requieren revisión', ruta: '/busquedas/pagos-revision',
    filtros: [
      { n: 'estado', l: 'Estado', op: [['', 'Pendiente y fallido'], ['pendiente', 'Pendiente'], ['fallido', 'Fallido']] },
      { n: 'metodo_pago', l: 'Método de pago', op: todos(['tarjeta', 'efectivo', 'contra entrega']) },
      { n: 'monto_min', l: 'Monto mínimo ($)', t: 'number' },
      { n: 'monto_max', l: 'Monto máximo ($)', t: 'number' }
    ]
  },
  {
    titulo: 'Clientes con más envíos y costos acumulados', ruta: '/busquedas/clientes-top',
    filtros: [{ n: 'min_envios', l: 'Mínimo de envíos', t: 'number' }]
  },
  {
    titulo: 'Repartidores con alto volumen de entregas', ruta: '/busquedas/repartidores-top',
    filtros: [{ n: 'min_entregados', l: 'Mínimo de envíos entregados', t: 'number' }]
  }
];

async function vistaBusquedas() {
  // Una tarjeta por búsqueda, con sus filtros y un botón Buscar
  const tarjetas = await Promise.all(BUSQUEDAS.map(async (b, i) => {
    const filtros = (await Promise.all(b.filtros.map(campoHTML))).join('');
    return `
      <article class="tarjeta">
        <h3>${i + 1}. ${b.titulo}</h3>
        <form class="filtros" data-i="${i}">${filtros}<button type="submit">Buscar</button></form>
        <div class="resultado" id="resultado-${i}"></div>
      </article>`;
  }));
  $('#vista').innerHTML = `<h2>Búsquedas</h2><div class="busquedas">${tarjetas.join('')}</div>`;

  document.querySelectorAll('.filtros').forEach((f) => {
    const buscar = async () => {
      const i = f.dataset.i;
      // Arma la URL con los filtros que el usuario llenó (los vacíos se omiten)
      const params = new URLSearchParams();
      for (const [k, v] of new FormData(f)) if (v !== '') params.append(k, v);
      try {
        const filas = await api(`${BUSQUEDAS[i].ruta}?${params}`);
        $(`#resultado-${i}`).innerHTML = tablaGenerica(filas);
      } catch (e) { avisar(e.message, true); }
    };
    f.addEventListener('submit', (ev) => { ev.preventDefault(); buscar(); });
    buscar(); // muestra resultados apenas se abre la pestaña
  });
}

// ---------- Menú ----------
const VISTAS = [
  ['clientes', 'Clientes', () => vistaCrud('clientes')],
  ['repartidores', 'Repartidores', () => vistaCrud('repartidores')],
  ['envios', 'Envíos', () => vistaCrud('envios')],
  ['busquedas', 'Búsquedas', vistaBusquedas]
];

function mostrar(id) {
  document.querySelectorAll('#menu button').forEach((b) => b.classList.toggle('activo', b.dataset.vista === id));
  VISTAS.find((v) => v[0] === id)[2]();
}

$('#menu').innerHTML = VISTAS.map(([id, texto]) => `<button data-vista="${id}">${texto}</button>`).join('');
$('#menu').addEventListener('click', (ev) => { if (ev.target.dataset.vista) mostrar(ev.target.dataset.vista); });
mostrar('clientes');