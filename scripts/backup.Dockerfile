FROM postgres:16-alpine
COPY backup-loop.sh /usr/local/bin/lifehub-backup-loop
COPY backup-files.sql /usr/local/bin/lifehub-backup-files.sql
ENTRYPOINT ["/bin/sh", "/usr/local/bin/lifehub-backup-loop"]
