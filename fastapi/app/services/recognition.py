import os
import logging
import time
import httpx
from app.models.base import BaseModelStrategy
from app.models.ollama import OllamaStrategy
from app.models.bailian import BailianStrategy
from app.models.mock import MockStrategy
from app.schemas.clothing import ClothingAttributes

logger = logging.getLogger("wardrobe.recognition")


class RecognitionError(Exception):
    """可映射到 HTTP 语义的识别失败，不携带底层异常细节。"""

    def __init__(
        self,
        code: str,
        public_message: str,
        duration_ms: int = 0,
    ) -> None:
        super().__init__(code)
        self.code = code
        self.public_message = public_message
        self.duration_ms = duration_ms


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
        except Exception as exc:
            duration_ms = int((time.perf_counter() - started) * 1000)
            # 只记录类型与耗时，避免异常串/签名地址/图片内容落日志
            logger.exception(
                "recognition_failed model=%s media_type=%s duration_ms=%s exc_type=%s",
                self.model_name,
                media_type,
                duration_ms,
                type(exc).__name__,
            )
            if isinstance(exc, (httpx.TimeoutException, TimeoutError)):
                raise RecognitionError(
                    "RECOGNITION_TIMEOUT",
                    "识别超时，请重试或改为手填",
                    duration_ms,
                ) from None
            if isinstance(exc, httpx.HTTPError):
                raise RecognitionError(
                    "IMAGE_FETCH_FAILED",
                    "无法读取待识别图片",
                    duration_ms,
                ) from None
            raise RecognitionError(
                "RECOGNITION_FAILED",
                "识别失败，请稍后重试",
                duration_ms,
            ) from None

        duration_ms = int((time.perf_counter() - started) * 1000)
        logger.info(
            "recognition_ok model=%s media_type=%s duration_ms=%s",
            self.model_name,
            media_type,
            duration_ms,
        )
        return attrs
