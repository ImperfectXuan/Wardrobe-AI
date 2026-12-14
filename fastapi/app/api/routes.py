import logging
from fastapi import APIRouter, HTTPException
from app.schemas.clothing import RecognizeRequest, RecognizeResponse
from app.services.recognition import RecognitionService

logger = logging.getLogger("wardrobe.recognition")
router = APIRouter()


@router.post("/recognize", response_model=RecognizeResponse)
async def recognize_clothing(req: RecognizeRequest):
    service = RecognitionService()
    try:
        attrs = await service.recognize(req.image_url, req.media_type)
        return RecognizeResponse(success=True, data=attrs, model=service.model_name)
    except Exception as e:
        logger.warning("recognition_request_failed model=%s", service.model_name)
        return RecognizeResponse(
            success=False, error=str(e), model=service.model_name
        )
