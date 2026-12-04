-- AlterTable
ALTER TABLE `devices` ADD COLUMN `last_ip` VARCHAR(45) NULL,
    ADD COLUMN `last_location` VARCHAR(150) NULL;
