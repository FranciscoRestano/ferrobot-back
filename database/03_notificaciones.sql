CREATE TABLE IF NOT EXISTS `notificaciones_internas` (
  `id` bigint unsigned NOT NULL AUTO_INCREMENT,
  `titulo` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mensaje` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `prioridad` enum('INFO','AVISO','URGENTE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'INFO',
  `destinatario_id` int unsigned DEFAULT NULL COMMENT 'NULL = comunicado general para todo el personal',
  `creado_por` int unsigned NOT NULL,
  `activa` tinyint(1) NOT NULL DEFAULT '1',
  `creado_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `expira_en` datetime DEFAULT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_notif_activa_destino` (`activa`,`destinatario_id`,`creado_en`),
  KEY `idx_notif_creado_por` (`creado_por`),
  CONSTRAINT `fk_notif_destinatario` FOREIGN KEY (`destinatario_id`) REFERENCES `usuarios` (`id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_notif_creador` FOREIGN KEY (`creado_por`) REFERENCES `usuarios` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `notificaciones_lecturas` (
  `notificacion_id` bigint unsigned NOT NULL,
  `usuario_id` int unsigned NOT NULL,
  `leida_en` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`notificacion_id`,`usuario_id`),
  KEY `idx_notif_lectura_usuario` (`usuario_id`),
  CONSTRAINT `fk_notif_lectura_notif` FOREIGN KEY (`notificacion_id`) REFERENCES `notificaciones_internas` (`id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_notif_lectura_usuario` FOREIGN KEY (`usuario_id`) REFERENCES `usuarios` (`id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
