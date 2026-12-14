"""模拟识别策略：固定上传记录联调与前端契约验证使用。"""

from app.models.base import BaseModelStrategy
from app.schemas.clothing import ClothingAttributes


class MockStrategy(BaseModelStrategy):
    @property
    def model_name(self) -> str:
        return "mock"

    async def recognize_clothing(
        self, image_url: str, media_type: str = "image/jpeg"
    ) -> ClothingAttributes:
        return ClothingAttributes(
            name="模拟识别上衣",
            category="上衣",
            color="蓝色",
            season="四季",
            style="休闲",
            material="纯棉",
        )
