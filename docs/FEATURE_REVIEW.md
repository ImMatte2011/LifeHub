# Valutazione delle funzioni dal progetto di riferimento

Il progetto ZIP è stato usato solo per osservare funzioni e flussi. Il suo codice, database locale, segreti e configurazione del provider non sono stati importati in LifeHub.

## Funzioni integrate

- **Registro attività amministrativo**: LifeHub raccoglieva già eventi in `core.audit_log`, ma non offriva un modo pratico per consultarli. La nuova schermata permette di filtrare per area, vedere chi ha eseguito l'azione e sfogliare i risultati a pagine. L'API è riservata agli amministratori.
- **Ricerca globale rapida**: il progetto di riferimento proponeva una ricerca in primo piano. LifeHub aveva già ricerca full-text e fuzzy dalla Home; ora è disponibile da ogni schermata con `Ctrl+K` o `⌘+K`, filtro per modulo attivo e risultati aggiornati mentre si scrive.
- **Timeline degli eventi**: gli eventi esistevano già, ma solo come elenco. La nuova vista li raggruppa per giorno e mese, con ricerca e navigazione tra i mesi; riusa la query eventi esistente con filtri e paginazione limitata.

## Funzioni rimandate o escluse

- **Grafo delle relazioni**: la struttura `shared.links` è presente, ma manca ancora un flusso completo nell'interfaccia per creare e mantenere collegamenti tra record. Una visualizzazione ora rischierebbe di essere quasi vuota; prima serve rendere gestibili quei collegamenti.
- **Esploratore SQL e modifica libera degli schemi**: l'app permette già di creare un namespace PostgreSQL. Un editor per DDL/SQL aumenterebbe molto la possibilità di errori e di alterazioni incompatibili; non serve al normale uso dei moduli.
- **Import/export JSON manuale**: gli aggiornamenti recenti hanno introdotto backup PostgreSQL verificati e archivi separati degli allegati. Un secondo formato di ripristino duplicato creerebbe ambiguità; prima sarebbe utile una procedura guidata che ripristini insieme dump e file.
- **Traduzione tramite provider esterni**: il vantaggio è limitato per un'istanza personale e introdurrebbe dipendenze, chiavi e invio di testo a servizi terzi. L'interfaccia resta traducibile in futuro senza legare il Core a un provider.
