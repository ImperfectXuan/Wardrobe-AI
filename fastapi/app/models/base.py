from abc import ABC, abstractmethod
from app.schemas.clothing import ClothingAttributes


class BaseModelStrategy(ABC):
    """识别策略。image_url 为可下载地址；media_type 为真实图片 MIME。"""

    @property
    @abstractmethod
    def model_name(self) -> str:
        ...

    @abstractmethod
    async def recognize_clothing(self, image_url: str, media_type: str = "image/jpeg") -> ClothingAttributes:
        """分析衣物图片，返回结构化属性"""
        ...
