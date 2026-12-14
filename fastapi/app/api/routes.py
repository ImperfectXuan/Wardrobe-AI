import logging
from fastapi import APIRouter
from app.schemas.clothing import RecognizeRequest, RecognizeResponse
from app.services.recognition import RecognitionService, RecognitionError

logger = logging.getLogger("wardrobe.recognition")
router = APIRouter()


@router.post("/recognize", response_model=RecognizeResponse)
async def recognize_clothing(req: RecognizeRequest):
    service = RecognitionService()
    try:
        attrs = await service.recognize(req.image_url, req.media_type)
        return RecognizeResponse(success=True, data=attrs, model=service.model_name)
    except RecognitionError as e:
        # 只回传稳定错误码与模型名，不透出底层异常（可能含签名地址）
        logger.warning(
            "recognition_request_failed model=%s code=%s duration_ms=%s",
            service.model_name,
            e.code,
            e.duration_ms,
        )
        return RecognizeResponse(
            success=False,
            error_code=e.code,
            error=e.public_message,
            model=service.model_name,
        )
    except Exception:
        logger.exception("recognition_request_unexpected model=%s", service.model_name)
        return RecognizeResponse(
            success=False,
            error_code="RECOGNITION_FAILED",
            error="识别失败，请稍后重试",
            model=service.model_name,
        )
