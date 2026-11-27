FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
CMD ["sh", "-c", "python -m app.etl.load_snapshot && uvicorn app.main:app --host 0.0.0.0 --port 8000"]
