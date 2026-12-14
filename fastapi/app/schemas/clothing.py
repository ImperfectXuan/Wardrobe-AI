from pydantic import BaseModel, Field


class RecognizeRequest(BaseModel):
    image_url: str
    media_type: str = Field(default="image/jpeg", description="图片 MIME 类型")


class ClothingAttributes(BaseModel):
    name: str
    category: str
    color: str
    season: str
    style: str
    material: str


class RecognizeResponse(BaseModel):
    success: bool
    data: ClothingAttributes | None = None
    error: str | None = None
    model: str | None = None
