# Wardrobe AI SDD 文档

这里存放从需求确认到上线验收过程中产生的文档。可以从 [V1.0 产品需求](../../PRD-v1.0.md) 查看首版范围，从 [分阶段实施路线图](../phased-implementation-roadmap.md) 查看已有实施计划。

## 目录

- [requirements/](requirements/) 存需求规格、使用场景、业务规则和验收条件。
- [design/](design/) 存技术方案、页面流程、模块分工和设计决策。
- [api/](api/) 存接口契约，包括请求、响应、权限、错误和示例。
- [data/](data/) 存数据模型、字段约束、迁移方案和数据兼容说明。
- [plans/](plans/) 存任务拆分、依赖、实施顺序和联调计划。
- [verification/](verification/) 存测试用例、联调结果、验收记录和部署验证。

## 关联同一需求的文档

同一需求可以用统一文件名关联。例如「衣物录入」的需求、接口和验收文档可以分别放在 `requirements/wardrobe-entry.md`、`api/wardrobe-entry.md` 和 `verification/wardrobe-entry.md`。在技术方案和接口文档中链接对应的需求规格，验收时记录实际结果和待验证项。

## 已有文档

- [衣物录入与分类需求规格](requirements/wardrobe-entry.md)
- [衣物录入与分类开发计划](plans/wardrobe-entry.md)
- [衣物录入与分类共享接口契约](api/wardrobe-entry.md)
- [云模型接入与成本方案](design/cloud-model-api.md)
- [B 线云模型增量开发提示词](plans/cloud-model-api-b-line.md)
- [MVP 补齐交接](handoff/mvp-completion.md)
- [项目创意文档](../../AI数字衣橱（Wardrobe%20AI）创意文档.md)
- [MVP 技术设计](../superpowers/specs/2026-07-22-wardrobe-ai-mvp-design.md)
- [MVP 实施计划](../superpowers/plans/2026-07-22-wardrobe-ai-mvp-plan.md)
