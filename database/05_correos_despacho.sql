-- Tabla de historial y respaldo de correos enviados desde el panel de administración.
-- Se crea también automáticamente al iniciar ferrobot-back (asegurarTablasNotificaciones).

CREATE TABLE IF NOT EXISTS `correos_despacho` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `notificacion_id` bigint unsigned DEFAULT NULL,
  `alcance` enum('GLOBAL','INDIVIDUAL','VENDEDORES') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'GLOBAL',
  `destinatario_id` int unsigned DEFAULT NULL,
  `destinatarios_emails` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `cantidad_destinatarios` int unsigned NOT NULL DEFAULT '1',
  `asunto` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mensaje` varchar(2000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `prioridad` enum('INFO','AVISO','URGENTE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INFO',
  `canal` enum('SMTP','BUZON_LOCAL') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'BUZON_LOCAL',
  `estado` enum('ENVIADO','GUARDADO_OFFLINE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'GUARDADO_OFFLINE',
  `detalle_entrega` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `archivo_eml` varchar(120) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `enviado_por` int unsigned NOT NULL,
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_correo_creado_en` (`creado_en`),
  KEY `idx_correo_notif` (`notificacion_id`),
  KEY `idx_correo_dest` (`destinatario_id`),
  KEY `idx_correo_enviado_por` (`enviado_por`),
  CONSTRAINT `fk_correo_notif` FOREIGN KEY (`notificacion_id`) REFERENCES `notificaciones_internas` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_correo_destinatario` FOREIGN KEY (`destinatario_id`) REFERENCES `usuarios` (`id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `fk_correo_enviado_por` FOREIGN KEY (`enviado_por`) REFERENCES `usuarios` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
