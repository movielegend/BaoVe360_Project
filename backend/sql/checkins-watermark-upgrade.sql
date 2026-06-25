IF OBJECT_ID('dbo.CheckIns', 'U') IS NULL
BEGIN
    PRINT 'CheckIns table does not exist yet.';
    RETURN;
END
GO

IF COL_LENGTH('dbo.CheckIns', 'originalPhotoUri') IS NULL
BEGIN
    ALTER TABLE CheckIns ADD originalPhotoUri NVARCHAR(500) NULL;
    PRINT 'Added CheckIns.originalPhotoUri';
END
GO

IF COL_LENGTH('dbo.CheckIns', 'displayPhotoUri') IS NULL
BEGIN
    ALTER TABLE CheckIns ADD displayPhotoUri NVARCHAR(500) NULL;
    PRINT 'Added CheckIns.displayPhotoUri';
END
GO

IF COL_LENGTH('dbo.CheckIns', 'watermarkCreated') IS NULL
BEGIN
    ALTER TABLE CheckIns ADD watermarkCreated BIT NOT NULL DEFAULT 0;
    PRINT 'Added CheckIns.watermarkCreated';
END
GO

IF COL_LENGTH('dbo.CheckIns', 'faceDistance') IS NULL
    ALTER TABLE CheckIns ADD faceDistance DECIMAL(10, 6) NULL;
GO

IF COL_LENGTH('dbo.CheckIns', 'faceSimilarity') IS NULL
    ALTER TABLE CheckIns ADD faceSimilarity DECIMAL(10, 6) NULL;
GO

IF COL_LENGTH('dbo.CheckIns', 'geminiResult') IS NULL
    ALTER TABLE CheckIns ADD geminiResult NVARCHAR(MAX) NULL;
GO

IF COL_LENGTH('dbo.CheckIns', 'livenessResult') IS NULL
    ALTER TABLE CheckIns ADD livenessResult NVARCHAR(MAX) NULL;
GO

IF COL_LENGTH('dbo.CheckIns', 'verificationScore') IS NULL
    ALTER TABLE CheckIns ADD verificationScore DECIMAL(5, 2) NULL;
GO

UPDATE CheckIns
SET originalPhotoUri = COALESCE(originalPhotoUri, photoUri),
    watermarkCreated = COALESCE(watermarkCreated, 0)
WHERE originalPhotoUri IS NULL OR watermarkCreated IS NULL;
GO
