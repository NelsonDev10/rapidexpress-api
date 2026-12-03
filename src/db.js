const { MongoClient } = require('mongodb');

let db = null;

async function conectar() {
  const client = new MongoClient(process.env.MONGODB_URI);
  await client.connect();
  db = client.db(process.env.DB_NAME || 'rapidexpress');
  console.log(`Conectado a MongoDB Atlas, base de datos: ${db.databaseName}`);
  return db;
}

function getDb() {
  if (!db) throw new Error('La base de datos aún no está conectada');
  return db;
}

module.exports = { conectar, getDb };