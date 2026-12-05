# Operazioni LifeHub

## Installazione su Raspberry Pi

LifeHub supporta Raspberry Pi 4 (64 bit) con Raspberry Pi OS/Debian, Docker Engine e il plugin Docker Compose. Installa Docker seguendo le istruzioni ufficiali per il sistema operativo e assicurati che l'utente possa eseguire Docker. Poi:

```bash
git clone <indirizzo-del-repository> LifeHub
cd LifeHub
./scripts/lifehub.sh install
```

Al primo avvio viene creato `.env` da `.env.example`. Modifica `POSTGRES_PASSWORD`, `SECRET_KEY` e `ADMIN_PASSWORD` con valori casuali e unici, poi ripeti `install`. Lo script avvia PostgreSQL, backend e interfaccia e aspetta che risultino sani. Apri `http://<indirizzo-del-raspberry-pi>:3000`.

## Aggiornamenti

```bash
./scripts/lifehub.sh update
```

Prima dell'aggiornamento vengono creati e verificati un dump PostgreSQL e un archivio dei file caricati. Lo script si ferma se trova modifiche locali, poi esegue un aggiornamento Git fast-forward, ricostruisce i container e attende lo stato sano. Conserva `.env`, `config/instance.yaml` e `backups/` durante migrazioni o reinstallazioni. Il backup precede il cambio dei file del progetto.

## Stato e backup manuali

```bash
./scripts/lifehub.sh status
./scripts/lifehub.sh backup
docker compose logs -f --tail=100
```

Un job automatico esegue ogni giorno il backup sia del database sia del volume file. Gli archivi sono scritti in `backups/`, verificati dopo la creazione e rimossi dopo 14 giorni. Modifica `BACKUP_INTERVAL_SECONDS` e `BACKUP_RETENTION_DAYS` in `.env` per cambiare frequenza e conservazione. Copia periodicamente la cartella `backups/` su un altro disco o dispositivo: il backup sullo stesso SSD non protegge da un guasto del disco.

## Ripristino

Il ripristino del database sostituisce i dati correnti:

```bash
./scripts/lifehub.sh restore backups/lifehub-<data>.dump
```

Lo script crea prima un backup corrente. I file allegati hanno un archivio corrispondente `lifehub-<data>-uploads.tar.gz`; per ripristinarli arresta LifeHub, estrai l'archivio nel volume `uploads_data` e poi riavvia i servizi. Conserva insieme il dump e l'archivio upload con lo stesso timestamp. Verifica sempre gli archivi prima di rimuovere una copia precedente.

## Sicurezza e manutenzione

- Non aggiungere `.env` al controllo versione e non condividere i suoi valori.
- Configura TOTP (codici temporanei) da Impostazioni e conserva i codici di recupero in un posto privato.
- Le sessioni possono essere revocate da Impostazioni; il cambio password revoca le altre sessioni.
- Per l'accesso da Internet usa un proxy con HTTPS e non esporre PostgreSQL.
- Le migrazioni Alembic vengono eseguite dal backend all'avvio.
- Controlla `/api/health`, `/api/core/extensions` e `/api/core/modules/active` dopo un aggiornamento.
