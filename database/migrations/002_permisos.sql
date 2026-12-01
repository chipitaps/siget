REVOKE ALL ON ALL TABLES IN SCHEMA public FROM siget_app;

GRANT USAGE ON SCHEMA public TO siget_app;

GRANT SELECT ON roles TO siget_app;
GRANT SELECT, INSERT, UPDATE ON usuarios TO siget_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON sesiones TO siget_app;
GRANT SELECT, INSERT ON categorias TO siget_app;
GRANT SELECT, INSERT, UPDATE ON productos TO siget_app;
GRANT SELECT, INSERT ON auditorias TO siget_app;
GRANT SELECT, INSERT ON auditoria_detalles TO siget_app;
GRANT UPDATE (estado, resuelta_por, resuelta_en, motivo_resolucion) ON auditoria_detalles TO siget_app;
GRANT SELECT, INSERT ON movimientos TO siget_app;
GRANT SELECT, INSERT ON bitacora TO siget_app;
