const router = require('express').Router();
const { getDb } = require('../db');
const { numero, manejarError } = require('../utils');

// Arma un filtro de rango { $gte, $lte } solo con los valores que llegaron
const rango = (min, max) => {
  const r = {};
  if (min !== undefined) r.$gte = min;
  if (max !== undefined) r.$lte = max;
  return Object.keys(r).length ? r : undefined;
};

// 1) Envíos pendientes o en ruta, filtrados por departamento y costo
// /api/busquedas/envios-activos?estado=pendiente&departamento=San Salvador&costo_min=5&costo_max=20
router.get('/envios-activos', async (req, res) => {
  try {
    const { estado, departamento } = req.query;

    // Por defecto trae pendientes y en ruta; si viene "estado", solo ese
    const filtro = { estado: { $in: ['pendiente', 'en ruta'] } };
    if (estado === 'pendiente' || estado === 'en ruta') filtro.estado = estado;
    if (departamento) filtro['direccion_destino.departamento'] = departamento;

    const costo = rango(numero(req.query.costo_min), numero(req.query.costo_max));
    if (costo) filtro.costo = costo;

    const datos = await getDb().collection('envios').aggregate([
      { $match: filtro },
      { $sort: { costo: -1 } },
      {
        $project: {
          _id: 0,
          codigo_rastreo: 1,
          estado: 1,
          departamento: '$direccion_destino.departamento',
          municipio: '$direccion_destino.municipio',
          costo: 1,
          fecha_envio: 1
        }
      }
    ]).toArray();
    res.json(datos);
  } catch (e) {
    manejarError(res, e);
  }
});

// 2) Repartidores disponibles, filtrados por zona asignada
// /api/busquedas/repartidores-disponibles?disponible=true&departamento=San Salvador&municipio=Soyapango
router.get('/repartidores-disponibles', async (req, res) => {
  try {
    const { disponible, departamento, municipio } = req.query;
    const filtro = { activo: disponible !== 'false' };

    if (departamento && municipio) {
      // Que el MISMO departamento de la zona contenga ese municipio
      filtro.zonas_asignadas = { $elemMatch: { departamento, municipios: municipio } };
    } else if (departamento) {
      filtro['zonas_asignadas.departamento'] = departamento;
    } else if (municipio) {
      filtro['zonas_asignadas.municipios'] = municipio;
    }

    const lista = await getDb().collection('repartidores').find(filtro).sort({ nombre: 1 }).toArray();
    res.json(lista.map((r) => ({
      nombre: r.nombre,
      licencia: r.licencia,
      telefono: r.telefono,
      disponible: r.activo ? 'Sí' : 'No',
      zonas: r.zonas_asignadas.map((z) => `${z.departamento}: ${z.municipios.join(', ')}`).join(' | ')
    })));
  } catch (e) {
    manejarError(res, e);
  }
});

// 3) Pagos que requieren revisión, filtrados por estado, monto y método de pago
// /api/busquedas/pagos-revision?estado=fallido&monto_min=10&monto_max=50&metodo_pago=tarjeta
router.get('/pagos-revision', async (req, res) => {
  try {
    const { estado, metodo_pago } = req.query;

    // Requieren revisión: pendientes y fallidos
    const filtro = { estado: { $in: ['pendiente', 'fallido'] } };
    if (estado === 'pendiente' || estado === 'fallido') filtro.estado = estado;
    if (metodo_pago) filtro.metodo_pago = metodo_pago;

    const monto = rango(numero(req.query.monto_min), numero(req.query.monto_max));
    if (monto) filtro.monto = monto;

    const datos = await getDb().collection('pagos').aggregate([
      { $match: filtro },
      { $sort: { fecha: -1 } },
      { $lookup: { from: 'envios', localField: 'id_envio', foreignField: '_id', as: 'envio' } },
      {
        $project: {
          _id: 0,
          codigo_rastreo: { $arrayElemAt: ['$envio.codigo_rastreo', 0] },
          monto: 1,
          metodo_pago: 1,
          estado: 1,
          fecha: 1
        }
      }
    ]).toArray();
    res.json(datos);
  } catch (e) {
    manejarError(res, e);
  }
});

// 4) Clientes con mayor cantidad de envíos y costos acumulados
// /api/busquedas/clientes-top?min_envios=2&limite=10
router.get('/clientes-top', async (req, res) => {
  try {
    const minimo = numero(req.query.min_envios) ?? 1;
    const limite = numero(req.query.limite) ?? 10;

    const datos = await getDb().collection('envios').aggregate([
      // Agrupa los envíos por cliente: cuenta y suma el costo
      { $group: { _id: '$id_cliente', cantidad_envios: { $sum: 1 }, costo_acumulado: { $sum: '$costo' } } },
      { $match: { cantidad_envios: { $gte: minimo } } },
      { $lookup: { from: 'clientes', localField: '_id', foreignField: '_id', as: 'cliente' } },
      { $unwind: '$cliente' },
      {
        $project: {
          _id: 0,
          cliente: '$cliente.nombre_completo',
          cantidad_envios: 1,
          costo_acumulado: { $round: ['$costo_acumulado', 2] }
        }
      },
      { $sort: { cantidad_envios: -1, costo_acumulado: -1 } },
      { $limit: limite }
    ]).toArray();
    res.json(datos);
  } catch (e) {
    manejarError(res, e);
  }
});

// 5) Repartidores con alto volumen de entregas (mínimo de envíos entregados)
// /api/busquedas/repartidores-top?min_entregados=2
router.get('/repartidores-top', async (req, res) => {
  try {
    const minimo = numero(req.query.min_entregados) ?? 1;

    const datos = await getDb().collection('envios').aggregate([
      { $match: { estado: 'entregado', id_repartidor: { $ne: null } } },
      { $group: { _id: '$id_repartidor', envios_entregados: { $sum: 1 }, costo_total: { $sum: '$costo' } } },
      { $match: { envios_entregados: { $gte: minimo } } },
      { $lookup: { from: 'repartidores', localField: '_id', foreignField: '_id', as: 'repartidor' } },
      { $unwind: '$repartidor' },
      {
        $project: {
          _id: 0,
          repartidor: '$repartidor.nombre',
          envios_entregados: 1,
          costo_total: { $round: ['$costo_total', 2] }
        }
      },
      { $sort: { envios_entregados: -1 } }
    ]).toArray();
    res.json(datos);
  } catch (e) {
    manejarError(res, e);
  }
});

module.exports = router;