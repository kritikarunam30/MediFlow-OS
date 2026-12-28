# The API as Render runs it (see render.yaml and docs/DEPLOY.md). To build it by hand, in backend/:
#   docker build -t mediflow-api .
FROM python:3.11-slim

# With "production" built in, a container without SECRET_KEY and DATABASE_URL refuses to start.
# OpenBLAS, the maths library, reserves memory for every core it sees, and the free plan has 512 MB.
ENV ENVIRONMENT=production \
    OPENBLAS_NUM_THREADS=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

# Before the code, so that a change in the code does not install everything again.
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Compiled once here instead of at every wake-up, where the free plan gives a tenth of a core.
RUN python -m compileall -q . && useradd --create-home app

# Visitors reach this process, so it must not be the administrator of its container.
USER app
# The chart library that the forecast loads lists the fonts on its first start. Do that here too.
RUN python -c "import matplotlib.font_manager"

# Never add ARG lines for keys: Render offers its settings to the build, and an ARG would store them in the image.
EXPOSE 10000
CMD ["python", "start.py"]
