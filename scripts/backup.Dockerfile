FROM postgis/postgis:16-3.4-alpine
COPY backup-loop.sh /usr/local/bin/lifehub-backup-loop
COPY backup-files.sql /usr/local/bin/lifehub-backup-files.sql
RUN sed -i 's/\r$//' /usr/local/bin/lifehub-backup-loop
ENTRYPOINT ["/bin/sh", "/usr/local/bin/lifehub-backup-loop"]
