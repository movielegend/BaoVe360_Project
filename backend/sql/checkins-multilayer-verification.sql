IF OBJECT_ID('dbo.CheckIns', 'U') IS NULL
BEGIN
    THROW 50001, 'CheckIns table does not exist.', 1;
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
