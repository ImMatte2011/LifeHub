# Operazioni LifeHub

## Installazione su Raspberry Pi

LifeHub supporta Raspberry Pi 4 con Raspberry Pi OS/Debian a 64 bit, Docker Engine e il plugin Docker Compose. L'immagine PostGIS del database è multi-architettura amd64/ARM64; l'immagine ufficiale `postgis/postgis` è solo amd64 e non va usata sul Raspberry. Verifica l'architettura con `uname -m`: deve restituire `aarch64` (o `arm64`). L'immagine separata per i backup usa PostgreSQL ufficiale solo per gli strumenti client (`pg_dump`, `pg_restore`, `psql`). Installa Docker seguendo le istruzioni ufficiali per il sistema operativo e assicurati che l'utente possa eseguire Docker. Poi:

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

Il servizio automatico crea un dump verificato del database e un archivio separato degli allegati. Da **Administration → Automatic backups** puoi impostare intervallo, giorni di conservazione, categorie incluse (immagini, PDF, video, documenti, audio, archivi e altri formati) e dimensione massima per singolo allegato. `0` significa nessun limite. Per impostazione iniziale sono selezionate tutte le categorie e non c'è un limite di dimensione.

La selezione degli allegati si basa sul formato MIME registrato al caricamento e, come riserva, sull'estensione del nome del file. Il dump del database viene sempre completo; la selezione si applica solo all'archivio binario degli allegati. Perciò, se escludi una categoria o file sopra il limite, i relativi record e riferimenti resteranno nel dump, ma i file esclusi non saranno recuperabili da quell'archivio. Nella pagina Administration viene mostrato anche il numero di allegati inclusi nell'ultimo backup automatico.

Gli archivi sono scritti in `backups/` e rimossi dopo il periodo di conservazione. `BACKUP_INTERVAL_SECONDS` e `BACKUP_RETENTION_DAYS` in `.env` sono i valori iniziali di riserva; le impostazioni salvate nell'applicazione hanno la precedenza. Copia periodicamente la cartella `backups/` su un altro disco o dispositivo: il backup sullo stesso SSD non protegge da un guasto del disco.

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
