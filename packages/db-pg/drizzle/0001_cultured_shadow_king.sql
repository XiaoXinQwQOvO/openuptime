CREATE TABLE `system_setting` (
	`id` varchar(32) NOT NULL,
	`smtp_host` varchar(255),
	`smtp_port` int,
	`smtp_secure` boolean NOT NULL DEFAULT false,
	`smtp_user` varchar(255),
	`smtp_pass` varchar(512),
	`email_from` varchar(255),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `system_setting_id` PRIMARY KEY(`id`)
);
