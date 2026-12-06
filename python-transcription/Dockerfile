FROM python:3.14-slim
WORKDIR /app
RUN useradd -m -u 1000 appuser
RUN chown -R appuser:appuser /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=appuser:appuser . .
USER appuser
CMD ["python", "gemini_transcribe_agent.py", "start"]
