# A voz das apresentações: o Kokoro em Python, a mesma versão e os mesmos
# modelos do bot do WhatsApp.
FROM python:3.12-slim AS modelos
RUN apt-get update \
  && apt-get install -y --no-install-recommends curl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# O modelo inteiro: o comprimido não sai mais rápido no processador.
RUN mkdir /kokoro \
  && curl -fsSL -o /kokoro/kokoro-v1.0.onnx https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx \
  && curl -fsSL -o /kokoro/voices-v1.0.bin https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin

FROM python:3.12-slim
# ffmpeg: o Kokoro devolve amostras cruas, e o portal guarda mp3.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg \
  && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir kokoro-onnx==0.6.1
COPY --from=modelos /kokoro /opt/kokoro/modelos
WORKDIR /app
COPY servidor.py ./
# Sem root: o serviço não escreve nada em disco.
RUN useradd --system --no-create-home voz
USER voz
EXPOSE 8000
CMD ["python", "-u", "servidor.py"]
