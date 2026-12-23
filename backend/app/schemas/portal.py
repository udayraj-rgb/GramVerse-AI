from typing import Literal
from pydantic import BaseModel, Field, ConfigDict, SecretStr


class Login(BaseModel):
    email: str = Field(max_length=255)
    password: SecretStr = Field(max_length=256)
    role: Literal["citizen", "survey", "panchayat", "admin"]


class Point(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    landmark: str = ""
    description: str = ""


class Record(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False, str_strip_whitespace=True)
    villageId: int = Field(gt=0)
    location: Point


class HouseholdInput(Record):
    headName: str = Field(min_length=1, max_length=255)
    familySize: int = Field(gt=0)
    annualIncome: float = Field(ge=0)
    casteCategory: str = Field(max_length=50)
    landHoldingAcres: float = Field(ge=0)
    drinkingWaterSource: str
    hasSanitationToilet: bool
    hasElectricity: bool
    aadhaarLastFour: str = Field(default="", max_length=4)
    rationCardType: str = "None"
    isKisanRegistered: bool = False
    matchedSchemeIds: list[str] = []


class AssetInput(Record):
    name: str = Field(min_length=1, max_length=255)
    type: str = Field(max_length=100)
    condition: Literal["Good", "Needs Maintenance", "Critical Repair"]
    installYear: int
    beneficiariesCount: int = Field(ge=0)


Category = Literal["Water", "Road", "Sanitation", "Electricity", "School", "Health"]


class Issue(Record):
    title: str = Field(min_length=1, max_length=255)
    description: str = Field(min_length=1, max_length=5000)
    category: Category
    severity: int = Field(ge=1, le=5)
    affectedPopulation: int = Field(ge=0)
    estimatedCostLakhs: float = Field(gt=0)
    voiceUrl: str | None = Field(default=None, max_length=4_000_000)
    imageUrl: str | None = Field(default=None, max_length=8_000_000)


class Review(BaseModel):
    status: Literal["Submitted", "In Review", "Work Order", "Resolved"] | None = None
    remarks: str | None = None
    category: Category | None = None
    reason: str = ""


class Announcement(BaseModel):
    villageId: int
    title: str = Field(min_length=1)
    content: str = Field(min_length=1)
    category: str
    priority: str
