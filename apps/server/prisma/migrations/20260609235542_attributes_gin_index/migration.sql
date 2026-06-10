-- GIN index to support filtering requirements by JSONB attribute values
CREATE INDEX "requirements_attributes_gin" ON "requirements" USING GIN ("attributes");
