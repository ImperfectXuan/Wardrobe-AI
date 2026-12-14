import os
import logging
import time
from app.models.base import BaseModelStrategy
from app.models.ollama import OllamaStrategy
from app.models.bailian import BailianStrategy
from app.models.mock import MockStrategy
from app.schemas.clothing import ClothingAttributes

logger = logging.getLogger("wardrobe.recognition")


def _get_strategy() -> BaseModelStrategy:
    model = os.getenv("MODEL", "ollama").lower()
    if model == "bailian":
        return BailianStrategy()
    if model == "mock":
        return MockStrategy()
    return OllamaStrategy()


class RecognitionService:
    def __init__(self):
        self.strategy = _get_strategy()

    @property
    def model_name(self) -> str:
        return self.strategy.model_name

    async def recognize(
        self, image_url: str, media_type: str = "image/jpeg"
    ) -> ClothingAttributes:
        started = time.perf_counter()
        try:
            attrs = await self.strategy.recognize_clothing(image_url, media_type)
        except Exception:
            duration_ms = int((time.perf_counter() - started) * 1000)
            # 不记录签名地址与图片内容
            logger.exception(
                "recognition_failed model=%s media_type=%s duration_ms=%s",
                self.model_name,
                media_type,
                duration_ms,
            )
            raise
        duration_ms = int((time.perf_counter() - started) * 1000)
        logger.info(
            "recognition_ok model=%s media_type=%s duration_ms=%s",
            self.model_name,
            media_type,
            duration_ms,
        )
        return attrs
