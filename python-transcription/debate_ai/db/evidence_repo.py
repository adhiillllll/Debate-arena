"""
Database operations for evidence_sources and evidence_chunks tables.
"""

import uuid

from psycopg2.extras import execute_values

from debate_ai.config import MATCH_COUNT, SIMILARITY_THRESHOLD
from debate_ai.db.connection import get_connection


# ---------------------------------------------------------------------------
# Write helpers (ingestion)
# ---------------------------------------------------------------------------

def insert_evidence(
    title: str,
    url: str,
    chunks: list[tuple[str, int, str]],
) -> str:
    """
    Insert one evidence_source row and its evidence_chunks.

    Parameters
    ----------
    title : str
        Human-readable title of the source.
    url : str
        Origin URL.
    chunks : list[tuple[str, int, str]]
        Each tuple is (content, chunkIndex, vector_str).

    Returns
    -------
    str
        The UUID of the newly created evidence_source.
    """
    source_id = str(uuid.uuid4())
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()

        cur.execute(
            """
            INSERT INTO public.evidence_sources (id, title, url, "sourceType", "retrievedAt")
            VALUES (%s, %s, %s, 'RESEARCH_PAPER', NOW())
            """,
            (source_id, title, url),
        )

        chunk_records = []
        for content, chunk_index, vector_str in chunks:
            chunk_id = str(uuid.uuid4())
            chunk_records.append((chunk_id, source_id, content, chunk_index, vector_str))

        insert_query = """
            INSERT INTO public.evidence_chunks (id, "sourceId", content, "chunkIndex", embedding)
            VALUES %s
        """
        execute_values(cur, insert_query, chunk_records)

        conn.commit()
        return source_id
    except Exception:
        if conn is not None:
            conn.rollback()
        raise
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()


# ---------------------------------------------------------------------------
# Read helpers (retrieval)
# ---------------------------------------------------------------------------

def match_evidence_chunks(
    vector_str: str,
    match_count: int = MATCH_COUNT,
    similarity_threshold: float = SIMILARITY_THRESHOLD,
    debate_id: str | None = None,
) -> list[dict]:
    """Find relevant pgvector chunks, optionally restricted to debate sources."""
    conn = None
    cur = None
    try:
        conn = get_connection()
        cur = conn.cursor()

        debate_filter = """
                AND EXISTS (
                    SELECT 1 FROM public.debate_evidence de
                    WHERE de."debateId" = %s::uuid AND de."sourceId" = ec."sourceId"
                )
        """ if debate_id else ""
        query = f"""
            SELECT
                ec.id,
                ec."sourceId",
                ec.content,
                ec."chunkIndex",
                (1 - (ec.embedding <=> %s::vector(768)))::double precision AS similarity,
                s.title,
                s.url
            FROM public.evidence_chunks ec
            JOIN public.evidence_sources s ON s.id = ec."sourceId"
            WHERE ec.embedding IS NOT NULL
                AND 1 - (ec.embedding <=> %s::vector(768)) >= %s
                {debate_filter}
            ORDER BY ec.embedding <=> %s::vector(768)
            LIMIT %s;
        """
        scope_params = (debate_id,) if debate_id else ()
        cur.execute(query, (vector_str, vector_str, similarity_threshold, *scope_params, vector_str, match_count))
        rows = cur.fetchall()

        results = []
        for row in rows:
            chunk_id, source_id, content, chunk_index, similarity, title, url = row
            results.append(
                {
                    "chunkId": str(chunk_id),
                    "sourceId": str(source_id),
                    "chunkIndex": chunk_index,
                    "similarity": round(float(similarity), 4),
                    "title": title,
                    "url": url,
                    "content": content,
                }
            )
        return results
    finally:
        if cur is not None:
            cur.close()
        if conn is not None:
            conn.close()
