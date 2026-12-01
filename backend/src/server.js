import { crearApp } from './app.js';
import { leerConfiguracion } from './config.js';
import { crearPool } from './db.js';

const configuracion = leerConfiguracion();
const pool = crearPool(configuracion.baseDatos);

await pool.query('SELECT 1');

const servidor = crearApp(pool, configuracion).listen(configuracion.puerto, configuracion.host, (error) => {
  if (error) {
    console.error(`No se pudo abrir el puerto ${configuracion.puerto}: ${error.message}`);
    process.exit(1);
  }
  console.log(`SIGET escuchando en http://${configuracion.host}:${configuracion.puerto} (pid ${process.pid})`);
});

function detener(senal) {
  console.log(`Señal ${senal} recibida, cerrando`);
  servidor.close(async () => {
    await pool.end();
    process.exit(0);
  });
  servidor.closeIdleConnections();
}

process.on('SIGTERM', () => detener('SIGTERM'));
process.on('SIGINT', () => detener('SIGINT'));
