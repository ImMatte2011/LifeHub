WITH schedule AS (
    SELECT value
    FROM core.settings
    WHERE key = 'backup_schedule'
), policy AS (
    SELECT
        COALESCE(
            schedule.value->'attachment_types',
            '["images","pdf","videos","documents","audio","archives","other"]'::jsonb
        ) AS categories,
        COALESCE((schedule.value->>'max_attachment_size_mb')::integer, 0) AS max_size_mb
    FROM (SELECT 1) AS one
    LEFT JOIN schedule ON true
), classified AS (
    SELECT
        files.storage_key,
        files.size_bytes,
        CASE
            WHEN COALESCE(files.mime_type, '') LIKE 'image/%'
              OR lower(files.filename) ~ '\.(jpg|jpeg|png|gif|webp|bmp|tif|tiff|heic|heif|avif)$' THEN 'images'
            WHEN COALESCE(files.mime_type, '') = 'application/pdf'
              OR lower(files.filename) ~ '\.pdf$' THEN 'pdf'
            WHEN COALESCE(files.mime_type, '') LIKE 'video/%'
              OR lower(files.filename) ~ '\.(mp4|mov|mkv|avi|webm|m4v|mpeg|mpg|3gp)$' THEN 'videos'
            WHEN COALESCE(files.mime_type, '') LIKE 'audio/%'
              OR lower(files.filename) ~ '\.(wav|mp3|aac|flac|m4a|ogg|opus)$' THEN 'audio'
            WHEN COALESCE(files.mime_type, '') LIKE 'text/%'
              OR COALESCE(files.mime_type, '') IN (
                    'application/rtf', 'application/msword',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                    'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
                    'application/vnd.oasis.opendocument.presentation', 'text/csv'
                )
              OR lower(files.filename) ~ '\.(txt|md|rtf|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp|csv|epub)$' THEN 'documents'
            WHEN COALESCE(files.mime_type, '') IN (
                    'application/zip', 'application/x-7z-compressed', 'application/vnd.rar',
                    'application/x-rar-compressed', 'application/gzip', 'application/x-tar',
                    'application/x-bzip2', 'application/x-xz'
                )
              OR lower(files.filename) ~ '\.(zip|7z|rar|gz|tgz|tar|bz2|xz)$' THEN 'archives'
            ELSE 'other'
        END AS category
    FROM shared.files AS files
)
SELECT classified.storage_key
FROM classified
CROSS JOIN policy
WHERE policy.categories ? classified.category
  AND (policy.max_size_mb = 0 OR classified.size_bytes <= policy.max_size_mb * 1024 * 1024)
ORDER BY classified.storage_key;
