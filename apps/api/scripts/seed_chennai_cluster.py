"""Seed script for KiranaPulse Chennai (Triplicane) 1 km cluster.

Populates:
- 5 Triplicane kirana shops within a 1 km radius (Senthil Stores + 4 partners)
- 300+ Indian FMCG Master SKUs with Tamil/Tanglish/English aliases
- Shop inventory (Senthil Stores out of Aavin Milk 1L; Murugan Provision ~180m away stocked)
- Sample household customers and Khata accounts

Usage:
    python -m scripts.seed_chennai_cluster            # Seeds Postgres if DATABASE_URL is set, else writes JSON snapshot
    python -m scripts.seed_chennai_cluster --json-only
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import os
import sys
import uuid
from dataclasses import asdict, dataclass
from decimal import Decimal
from pathlib import Path
from typing import Any

# Ensure apps/api is on sys.path when run directly
API_ROOT = Path(__file__).resolve().parent.parent
if str(API_ROOT) not in sys.path:
    sys.path.insert(0, str(API_ROOT))

from app.config import settings  # noqa: E402

CLUSTER_NAMESPACE = uuid.UUID("7b8e1c4a-9d2f-4c6b-8e1a-3f5d7a9c1b02")
CLUSTER_ID = uuid.uuid5(CLUSTER_NAMESPACE, "triplicane-cluster-1")
DEFAULT_SNAPSHOT_PATH = API_ROOT / "app" / "data" / "chennai_cluster_seed.json"


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Return great-circle distance in meters between two WGS84 coordinates."""
    r = 6_371_000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


@dataclass(frozen=True)
class SeedShop:
    id: str
    slug: str
    name: str
    owner_name: str
    phone: str
    upi_vpa: str
    lat: float
    lng: float
    cluster_id: str
    trust_score: int
    reciprocity_ratio: str
    is_active: bool = True


@dataclass(frozen=True)
class SeedSKU:
    id: str
    canonical_name: str
    brand: str
    category: str
    unit_size: str
    mrp: str
    wholesale_est: str
    aliases: list[str]


@dataclass(frozen=True)
class SeedInventory:
    id: str
    shop_id: str
    sku_id: str
    stock_qty: str
    selling_price: str
    wholesale_cost: str
    clear_slow_stock: bool
    is_published: bool = True


@dataclass(frozen=True)
class SeedCustomer:
    id: str
    name: str
    phone: str
    address: str


@dataclass(frozen=True)
class SeedKhataAccount:
    id: str
    shop_id: str
    customer_id: str
    credit_limit: str
    current_balance: str


def build_triplicane_shops() -> list[SeedShop]:
    """Return 5 Triplicane shops all within 1 km of Senthil Stores."""
    raw_shops = [
        ("senthil-stores", "Senthil Stores", "Senthil Nathan", "+919840100001", "senthil.stores@okicici", 13.0588, 80.2756, 782, "1.1500"),
        ("murugan-provision", "Murugan Provision Store", "Muruganandam K", "+919840100002", "murugan.prov@okaxis", 13.0602, 80.2764, 745, "1.0800"),
        ("lakshmi-super-mart", "Lakshmi Super Mart", "Lakshmi Narayanan", "+919840100003", "lakshmi.mart@oksbi", 13.0562, 80.2775, 810, "1.2200"),
        ("bala-kirana", "Bala & Co Kirana", "Balasubramanian R", "+919840100004", "bala.kirana@okhdfcbank", 13.0625, 80.2728, 695, "0.9500"),
        ("kaveri-daily-needs", "Kaveri Daily Needs", "Kaveri Selvam", "+919840100005", "kaveri.needs@okicici", 13.0531, 80.2718, 720, "1.0200"),
    ]
    return [
        SeedShop(
            id=str(uuid.uuid5(CLUSTER_NAMESPACE, f"shop:{slug}")),
            slug=slug,
            name=name,
            owner_name=owner,
            phone=phone,
            upi_vpa=upi,
            lat=lat,
            lng=lng,
            cluster_id=str(CLUSTER_ID),
            trust_score=trust,
            reciprocity_ratio=recip,
        )
        for slug, name, owner, phone, upi, lat, lng, trust, recip in raw_shops
    ]


# Curated Indian FMCG product families:
# (base_name, brand, category, [(unit_size, mrp, wholesale_est), ...], aliases)
FMCG_FAMILIES: list[tuple[str, str, str, list[tuple[str, str, str]], list[str]]] = [
    # Dairy & Beverages
    ("Aavin Full Cream Milk", "Aavin", "Dairy", [("500ml", "30.00", "27.50"), ("1L", "60.00", "55.00")], ["aavin paal", "aavin milk", "orange packet milk", "paal"]),
    ("Aavin Standardized Milk", "Aavin", "Dairy", [("500ml", "25.00", "22.80"), ("1L", "50.00", "45.60")], ["aavin green milk", "green paal", "milk"]),
    ("Aavin Toned Milk", "Aavin", "Dairy", [("500ml", "22.00", "20.00"), ("1L", "44.00", "40.00")], ["aavin blue milk", "blue paal"]),
    ("Aavin Curd", "Aavin", "Dairy", [("200g", "20.00", "17.50"), ("400g", "38.00", "33.50"), ("1L", "85.00", "75.00")], ["thayir", "curd", "dahi", "aavin thayir"]),
    ("Hatsun Curd", "Hatsun", "Dairy", [("200g", "22.00", "19.00"), ("450g", "45.00", "39.50")], ["hatsun thayir", "arokya curd"]),
    ("Amul Butter", "Amul", "Dairy", [("100g", "60.00", "54.00"), ("500g", "285.00", "258.00")], ["vennai", "butter", "amul vennai"]),
    ("Amul Taaza Milk", "Amul", "Dairy", [("500ml", "35.00", "31.50"), ("1L", "72.00", "65.00")], ["amul tetra milk", "amul paal"]),
    ("Amul Paneer", "Amul", "Dairy", [("200g", "95.00", "83.00")], ["paneer", "fresh paneer"]),
    ("Milky Mist Paneer", "Milky Mist", "Dairy", [("200g", "110.00", "96.00"), ("500g", "260.00", "228.00")], ["milky mist paneer"]),
    ("Idhayam Idli Dosa Batter", "ID Fresh", "Dairy", [("1kg", "90.00", "76.00")], ["idli maavu", "dosa batter", "maavu"]),
    ("Bru Instant Coffee", "Bru", "Beverages", [("50g", "115.00", "99.00"), ("100g", "220.00", "190.00"), ("200g", "410.00", "355.00")], ["bru coffee", "coffee powder", "kaapi"]),
    ("Sunrise Instant Coffee", "Nescafe", "Beverages", [("50g", "110.00", "95.00"), ("100g", "210.00", "182.00"), ("200g", "395.00", "342.00")], ["sunrise coffee"]),
    ("Nescafe Classic", "Nescafe", "Beverages", [("45g", "175.00", "152.00"), ("90g", "330.00", "288.00")], ["nescafe"]),
    ("3 Roses Tea", "Brooke Bond", "Beverages", [("100g", "75.00", "65.00"), ("250g", "180.00", "156.00"), ("500g", "350.00", "305.00")], ["tea thool", "3 roses", "chai patti"]),
    ("Red Label Tea", "Brooke Bond", "Beverages", [("100g", "68.00", "59.00"), ("250g", "165.00", "144.00"), ("500g", "320.00", "280.00")], ["red label", "tea"]),
    ("Taj Mahal Tea", "Brooke Bond", "Beverages", [("100g", "95.00", "83.00"), ("250g", "230.00", "202.00")], ["taj mahal tea"]),
    ("Horlicks Classic Malt", "Horlicks", "Beverages", [("200g", "140.00", "122.00"), ("500g", "295.00", "258.00"), ("1kg", "540.00", "475.00")], ["horlicks"]),
    ("Boost Health Drink", "Boost", "Beverages", [("200g", "135.00", "118.00"), ("500g", "285.00", "250.00")], ["boost"]),
    ("Maaza Mango Drink", "Maaza", "Beverages", [("250ml", "20.00", "17.00"), ("600ml", "42.00", "36.00"), ("1.2L", "75.00", "64.00")], ["maaza", "mango juice"]),
    ("Bisleri Mineral Water", "Bisleri", "Beverages", [("500ml", "10.00", "7.50"), ("1L", "20.00", "15.00"), ("2L", "30.00", "23.00")], ["water bottle", "bisleri"]),

    # Staples, Rice, Atta & Pulses
    ("Toor Dal", "Unbranded", "Pulses", [("500g", "85.00", "74.00"), ("1kg", "165.00", "144.00"), ("2kg", "325.00", "284.00")], ["thuvaram paruppu", "toor dal", "arhar dal", "paruppu"]),
    ("Urad Dal Whole", "Unbranded", "Pulses", [("500g", "92.00", "80.00"), ("1kg", "180.00", "158.00")], ["ulundhu", "urad dal", "ulutham paruppu"]),
    ("Moong Dal", "Unbranded", "Pulses", [("500g", "78.00", "68.00"), ("1kg", "152.00", "133.00")], ["pasi paruppu", "moong dal"]),
    ("Chana Dal", "Unbranded", "Pulses", [("500g", "58.00", "50.00"), ("1kg", "112.00", "98.00")], ["kadalai paruppu", "chana dal"]),
    ("Fried Gram", "Unbranded", "Pulses", [("250g", "38.00", "32.00"), ("500g", "72.00", "62.00")], ["pottukadalai", "roasted gram"]),
    ("Kabul Chana", "Unbranded", "Pulses", [("500g", "95.00", "82.00"), ("1kg", "185.00", "160.00")], ["kondakadalai", "chickpeas"]),
    ("Black Chana", "Unbranded", "Pulses", [("500g", "62.00", "53.00"), ("1kg", "120.00", "104.00")], ["karuppu kondakadalai", "kala chana"]),
    ("Ponni Boiled Rice", "India Gate", "Rice & Grains", [("1kg", "72.00", "62.00"), ("5kg", "345.00", "302.00"), ("10kg", "680.00", "595.00"), ("25kg", "1650.00", "1460.00")], ["ponni arisi", "ponni rice", "arisi"]),
    ("Sona Masoori Rice", "Royal", "Rice & Grains", [("1kg", "70.00", "60.00"), ("5kg", "335.00", "292.00"), ("10kg", "660.00", "578.00")], ["sona masoori", "raw rice", "pacharisi"]),
    ("Idli Rice", "Unbranded", "Rice & Grains", [("1kg", "58.00", "50.00"), ("5kg", "275.00", "240.00"), ("10kg", "540.00", "472.00")], ["idli arisi", "idli rice"]),
    ("India Gate Basmati Rice", "India Gate", "Rice & Grains", [("1kg", "135.00", "116.00"), ("5kg", "640.00", "555.00")], ["basmati", "biryani rice"]),
    ("Aashirvaad Whole Wheat Atta", "Aashirvaad", "Flour", [("1kg", "65.00", "56.00"), ("5kg", "295.00", "258.00"), ("10kg", "575.00", "505.00")], ["atta", "godhumai maavu", "wheat flour"]),
    ("Pillsbury Chakki Fresh Atta", "Pillsbury", "Flour", [("1kg", "62.00", "54.00"), ("5kg", "285.00", "248.00")], ["pillsbury atta"]),
    ("Besan Gram Flour", "Fortune", "Flour", [("500g", "68.00", "58.00"), ("1kg", "130.00", "112.00")], ["kadalai maavu", "besan"]),
    ("Sooji Rava", "Naga", "Flour", [("500g", "38.00", "32.00"), ("1kg", "72.00", "62.00")], ["rava", "sooji", "bombay rava"]),
    ("Maida Refined Flour", "Naga", "Flour", [("500g", "34.00", "29.00"), ("1kg", "65.00", "56.00")], ["maida"]),
    ("Rice Flour", "Naga", "Flour", [("500g", "36.00", "30.00"), ("1kg", "68.00", "58.00")], ["arisi maavu", "rice flour"]),
    ("Thick Poha", "Unbranded", "Rice & Grains", [("500g", "42.00", "35.00"), ("1kg", "80.00", "68.00")], ["aval", "poha", "avalakki"]),
    ("Sugar", "Unbranded", "Staples", [("500g", "26.00", "22.50"), ("1kg", "50.00", "44.00"), ("5kg", "245.00", "218.00")], ["sarkkarai", "cheeni", "sugar"]),
    ("Jaggery Powder", "24 Mantra", "Staples", [("500g", "65.00", "55.00"), ("1kg", "125.00", "106.00")], ["vellam", "naatu sarkkarai", "jaggery"]),
    ("Tata Salt", "Tata", "Staples", [("500g", "15.00", "12.80"), ("1kg", "28.00", "24.00")], ["uppu", "salt", "tata uppu"]),
    ("Tata Crystal Salt", "Tata", "Staples", [("1kg", "24.00", "20.50")], ["kalluppu", "rock salt"]),

    # Oils & Ghee
    ("Gold Winner Refined Sunflower Oil", "Gold Winner", "Oils & Ghee", [("500ml", "82.00", "73.00"), ("1L", "158.00", "142.00"), ("5L", "775.00", "705.00")], ["gold winner", "sunflower oil", "ennai"]),
    ("Fortune Sunlite Sunflower Oil", "Fortune", "Oils & Ghee", [("1L", "162.00", "145.00"), ("5L", "795.00", "720.00")], ["fortune oil"]),
    ("Idhayam Gingelly Oil", "Idhayam", "Oils & Ghee", [("200ml", "95.00", "83.00"), ("500ml", "225.00", "198.00"), ("1L", "435.00", "385.00")], ["nallennai", "idhayam", "gingelly oil", "sesame oil"]),
    ("Saffola Gold Oil", "Saffola", "Oils & Ghee", [("1L", "210.00", "186.00"), ("5L", "1020.00", "910.00")], ["saffola"]),
    ("Parachute Coconut Oil", "Parachute", "Oils & Ghee", [("100ml", "45.00", "39.00"), ("250ml", "105.00", "92.00"), ("500ml", "198.00", "174.00")], ["thengai ennai", "coconut oil"]),
    ("Aavin Pure Ghee", "Aavin", "Oils & Ghee", [("100ml", "85.00", "75.00"), ("200ml", "165.00", "146.00"), ("500ml", "395.00", "352.00")], ["nei", "aavin nei", "ghee"]),
    ("GRB Pure Cow Ghee", "GRB", "Oils & Ghee", [("100ml", "92.00", "80.00"), ("200ml", "178.00", "156.00"), ("500ml", "425.00", "375.00")], ["grb nei", "grb ghee"]),

    # Spices & Masalas
    ("Sakthi Turmeric Powder", "Sakthi", "Spices", [("50g", "22.00", "18.00"), ("100g", "42.00", "35.00"), ("200g", "80.00", "67.00")], ["manjal thool", "haldi", "turmeric"]),
    ("Sakthi Chilli Powder", "Sakthi", "Spices", [("50g", "28.00", "23.00"), ("100g", "52.00", "43.00"), ("200g", "98.00", "82.00")], ["milagai thool", "chilli powder"]),
    ("Sakthi Coriander Powder", "Sakthi", "Spices", [("100g", "38.00", "31.00"), ("200g", "72.00", "60.00")], ["malli thool", "dhaniya powder"]),
    ("Sakthi Sambar Powder", "Sakthi", "Spices", [("50g", "28.00", "23.00"), ("100g", "54.00", "45.00"), ("200g", "102.00", "85.00")], ["sambar podi", "sambar masala"]),
    ("Sakthi Rasam Powder", "Sakthi", "Spices", [("50g", "30.00", "25.00"), ("100g", "56.00", "46.00")], ["rasam podi"]),
    ("Aachi Chicken Masala", "Aachi", "Spices", [("50g", "32.00", "26.50"), ("100g", "60.00", "50.00")], ["chicken masala"]),
    ("Aachi Mutton Masala", "Aachi", "Spices", [("50g", "34.00", "28.00"), ("100g", "64.00", "53.00")], ["mutton masala"]),
    ("Aachi Kulambu Chilli Masala", "Aachi", "Spices", [("100g", "52.00", "43.00"), ("200g", "98.00", "82.00")], ["kulambu milagai thool"]),
    ("Everest Garam Masala", "Everest", "Spices", [("50g", "48.00", "40.00"), ("100g", "92.00", "77.00")], ["garam masala"]),
    ("MTR Bisibelebath Powder", "MTR", "Spices", [("100g", "68.00", "57.00")], ["mtr powder"]),
    ("Tamarind Seedless", "Unbranded", "Spices", [("250g", "65.00", "54.00"), ("500g", "125.00", "105.00")], ["puli", "imli", "tamarind"]),
    ("Mustard Seeds", "Unbranded", "Spices", [("100g", "22.00", "18.00"), ("250g", "48.00", "40.00")], ["kadugu", "rai", "mustard"]),
    ("Cumin Seeds", "Unbranded", "Spices", [("100g", "68.00", "56.00"), ("250g", "162.00", "136.00")], ["jeeragam", "jeera", "cumin"]),
    ("Black Pepper Whole", "Unbranded", "Spices", [("50g", "58.00", "48.00"), ("100g", "110.00", "92.00")], ["milagu", "kali mirch", "pepper"]),
    ("Fenugreek Seeds", "Unbranded", "Spices", [("100g", "24.00", "19.50")], ["vendhayam", "methi"]),
    ("LG Asafoetida Powder", "LG", "Spices", [("50g", "68.00", "57.00"), ("100g", "130.00", "110.00")], ["perungayam", "hing"]),

    # Noodles, Snacks & Biscuits
    ("Maggi 2-Minute Masala Noodles", "Nestle", "Snacks & Noodles", [("70g", "14.00", "11.80"), ("280g", "56.00", "48.00"), ("560g", "108.00", "94.00")], ["maggi", "noodles"]),
    ("Sunfeast YiPPee Noodles", "ITC", "Snacks & Noodles", [("70g", "14.00", "11.50"), ("280g", "54.00", "46.00")], ["yippee"]),
    ("MTR Vermicelli Semiya", "MTR", "Snacks & Noodles", [("180g", "25.00", "21.00"), ("450g", "55.00", "47.00"), ("900g", "105.00", "90.00")], ["semiya", "vermicelli"]),
    ("Parle-G Gold Biscuits", "Parle", "Biscuits", [("100g", "10.00", "8.50"), ("250g", "25.00", "21.20"), ("800g", "85.00", "73.00")], ["parle g", "biscuit"]),
    ("Britannia Good Day Butter", "Britannia", "Biscuits", [("75g", "10.00", "8.40"), ("200g", "35.00", "29.50"), ("600g", "110.00", "94.00")], ["good day"]),
    ("Britannia Marie Gold", "Britannia", "Biscuits", [("120g", "15.00", "12.80"), ("250g", "35.00", "29.80"), ("500g", "68.00", "58.00")], ["marie biscuit", "marie gold"]),
    ("Britannia Bourbon", "Britannia", "Biscuits", [("60g", "10.00", "8.40"), ("150g", "30.00", "25.50")], ["bourbon"]),
    ("Cadbury Oreo Vanilla", "Cadbury", "Biscuits", [("50g", "10.00", "8.50"), ("120g", "35.00", "29.50"), ("300g", "80.00", "68.00")], ["oreo"]),
    ("Lay's Classic Salted", "Lay's", "Snacks", [("28g", "10.00", "8.20"), ("52g", "20.00", "16.50"), ("90g", "50.00", "42.00")], ["lays", "chips"]),
    ("Lay's India's Magic Masala", "Lay's", "Snacks", [("28g", "10.00", "8.20"), ("52g", "20.00", "16.50")], ["blue lays", "magic masala"]),
    ("Kurkure Masala Munch", "Kurkure", "Snacks", [("36g", "10.00", "8.20"), ("75g", "20.00", "16.50")], ["kurkure"]),
    ("Haldiram's Bhujia Sev", "Haldiram's", "Snacks", [("150g", "45.00", "38.00"), ("400g", "110.00", "93.00")], ["bhujia", "mixture"]),
    ("Cadbury Dairy Milk", "Cadbury", "Confectionery", [("13g", "10.00", "8.50"), ("23g", "20.00", "17.00"), ("50g", "45.00", "38.50")], ["dairy milk", "chocolate"]),
    ("Kissan Mixed Fruit Jam", "Kissan", "Spreads", [("200g", "75.00", "64.00"), ("500g", "165.00", "142.00")], ["kissan jam", "jam"]),
    ("Dabur Honey", "Dabur", "Spreads", [("100g", "70.00", "59.00"), ("250g", "145.00", "124.00"), ("500g", "260.00", "222.00")], ["then", "honey", "dabur honey"]),

    # Personal Care
    ("Lux Velvet Touch Soap", "Lux", "Personal Care", [("100g", "38.00", "32.00"), ("4x100g", "140.00", "119.00")], ["lux soap", "soap"]),
    ("Lifebuoy Total 10 Soap", "Lifebuoy", "Personal Care", [("125g", "36.00", "30.50"), ("4x125g", "135.00", "115.00")], ["lifebuoy"]),
    ("Dove Cream Beauty Bar", "Dove", "Personal Care", [("100g", "68.00", "58.00"), ("3x100g", "190.00", "162.00")], ["dove soap"]),
    ("Santoor Sandal Soap", "Santoor", "Personal Care", [("100g", "38.00", "32.00"), ("4x100g", "142.00", "120.00")], ["santoor"]),
    ("Hamam Neem Soap", "Hamam", "Personal Care", [("100g", "38.00", "32.00"), ("4x100g", "144.00", "122.00")], ["hamam"]),
    ("Dettol Original Soap", "Dettol", "Personal Care", [("75g", "35.00", "29.50"), ("125g", "55.00", "47.00")], ["dettol soap"]),
    ("Clinic Plus Strong & Long Shampoo", "Clinic Plus", "Personal Care", [("80ml", "55.00", "46.50"), ("175ml", "115.00", "98.00"), ("340ml", "210.00", "178.00")], ["clinic plus", "shampoo"]),
    ("Head & Shoulders Cool Menthol", "Head & Shoulders", "Personal Care", [("180ml", "195.00", "166.00"), ("340ml", "360.00", "306.00")], ["head and shoulders"]),
    ("Colgate Dental Cream", "Colgate", "Personal Care", [("100g", "68.00", "58.00"), ("200g", "128.00", "109.00")], ["colgate", "toothpaste", "paste"]),
    ("Pepsodent Germicheck", "Pepsodent", "Personal Care", [("100g", "62.00", "52.50"), ("200g", "118.00", "100.00")], ["pepsodent"]),
    ("Close Up Red Hot", "Close Up", "Personal Care", [("80g", "65.00", "55.00"), ("150g", "115.00", "98.00")], ["closeup"]),
    ("Vicks VapoRub", "Vicks", "Personal Care", [("25ml", "95.00", "81.00"), ("50ml", "175.00", "149.00")], ["vicks"]),
    ("Whisper Ultra Clean Pads", "Whisper", "Personal Care", [("7pcs", "98.00", "83.00"), ("15pcs", "195.00", "166.00")], ["whisper", "sanitary pads"]),
    ("Stayfree Secure Cottony", "Stayfree", "Personal Care", [("7pcs", "52.00", "44.00"), ("18pcs", "125.00", "106.00")], ["stayfree"]),

    # Home Care & Cleaning
    ("Surf Excel Easy Wash Detergent", "Surf Excel", "Home Care", [("500g", "75.00", "64.00"), ("1kg", "145.00", "124.00"), ("2kg", "280.00", "240.00")], ["surf excel", "washing powder"]),
    ("Rin Detergent Powder", "Rin", "Home Care", [("500g", "52.00", "44.00"), ("1kg", "98.00", "84.00")], ["rin powder"]),
    ("Ariel Matic Front Load", "Ariel", "Home Care", [("500g", "125.00", "106.00"), ("1kg", "240.00", "205.00")], ["ariel"]),
    ("Tide Plus Jasmine", "Tide", "Home Care", [("500g", "68.00", "58.00"), ("1kg", "130.00", "111.00")], ["tide"]),
    ("Rin Bar", "Rin", "Home Care", [("150g", "15.00", "12.50"), ("250g", "25.00", "21.00")], ["rin soap", "rin bar"]),
    ("Vim Dishwash Bar", "Vim", "Home Care", [("200g", "20.00", "16.80"), ("500g", "48.00", "40.50")], ["vim bar", "vessel soap"]),
    ("Vim Dishwash Gel Lemon", "Vim", "Home Care", [("250ml", "58.00", "49.00"), ("500ml", "108.00", "92.00"), ("750ml", "155.00", "132.00")], ["vim liquid", "vim gel"]),
    ("Sabena Scouring Powder", "Sabena", "Home Care", [("500g", "30.00", "25.00"), ("1kg", "55.00", "46.00")], ["sabena"]),
    ("Harpic Power Plus", "Harpic", "Home Care", [("200ml", "45.00", "38.00"), ("500ml", "105.00", "89.00"), ("1L", "195.00", "166.00")], ["harpic"]),
    ("Lizol Floor Cleaner Citrus", "Lizol", "Home Care", [("200ml", "52.00", "44.00"), ("500ml", "115.00", "98.00"), ("1L", "215.00", "183.00")], ["lizol", "floor cleaner"]),
    ("Dettol Antiseptic Liquid", "Dettol", "Home Care", [("60ml", "36.00", "30.50"), ("125ml", "68.00", "58.00"), ("250ml", "128.00", "109.00")], ["dettol liquid"]),
    ("Comfort Fabric Conditioner", "Comfort", "Home Care", [("220ml", "58.00", "49.00"), ("860ml", "225.00", "192.00")], ["comfort"]),
    ("Good Knight Gold Flash Refill", "Good Knight", "Home Care", [("45ml", "82.00", "70.00"), ("2x45ml", "155.00", "132.00")], ["good knight", "mosquito liquid"]),
    ("All Out Ultra Refill", "All Out", "Home Care", [("45ml", "80.00", "68.00")], ["all out"]),

    # Additional Everyday Kirana Essentials (to exceed 300 SKUs cleanly)
    ("Sakthi Garam Masala", "Sakthi", "Spices", [("50g", "40.00", "33.00"), ("100g", "76.00", "63.00")], ["sakthi garam masala"]),
    ("Aachi Biriyani Masala", "Aachi", "Spices", [("50g", "35.00", "29.00"), ("100g", "66.00", "55.00")], ["biryani masala"]),
    ("Aachi Egg Curry Masala", "Aachi", "Spices", [("50g", "30.00", "25.00")], ["egg masala"]),
    ("MTR Sambar Powder", "MTR", "Spices", [("100g", "62.00", "52.00"), ("200g", "118.00", "99.00")], ["mtr sambar"]),
    ("MTR Rasam Powder", "MTR", "Spices", [("100g", "64.00", "53.00")], ["mtr rasam"]),
    ("MTR Gulab Jamun Mix", "MTR", "Ready Mix", [("175g", "115.00", "98.00"), ("500g", "285.00", "242.00")], ["gulab jamun mix"]),
    ("MTR Rava Idli Mix", "MTR", "Ready Mix", [("200g", "65.00", "55.00"), ("500g", "145.00", "124.00")], ["rava idli mix"]),
    ("Anil Vermicelli", "Anil", "Snacks & Noodles", [("180g", "24.00", "20.00"), ("500g", "58.00", "49.00")], ["anil semiya"]),
    ("Anil Ragi Vermicelli", "Anil", "Snacks & Noodles", [("180g", "28.00", "23.50")], ["ragi semiya"]),
    ("Bambino Vermicelli", "Bambino", "Snacks & Noodles", [("400g", "52.00", "44.00"), ("850g", "105.00", "89.00")], ["bambino semiya"]),
    ("Quaker Oats", "Quaker", "Breakfast", [("400g", "95.00", "81.00"), ("1kg", "210.00", "178.00")], ["oats"]),
    ("Kellogg's Corn Flakes", "Kellogg's", "Breakfast", [("250g", "115.00", "98.00"), ("475g", "205.00", "174.00")], ["corn flakes"]),
    ("Tata Sampann Toor Dal", "Tata Sampann", "Pulses", [("500g", "98.00", "85.00"), ("1kg", "192.00", "167.00")], ["tata toor dal"]),
    ("Tata Sampann Chana Dal", "Tata Sampann", "Pulses", [("500g", "68.00", "58.00"), ("1kg", "132.00", "114.00")], ["tata chana dal"]),
    ("Tata Sampann Moong Dal", "Tata Sampann", "Pulses", [("500g", "88.00", "76.00"), ("1kg", "172.00", "149.00")], ["tata moong dal"]),
    ("Tata Sampann Poha", "Tata Sampann", "Rice & Grains", [("500g", "52.00", "44.00")], ["tata poha"]),
    ("Fortune Soyabean Oil", "Fortune", "Oils & Ghee", [("1L", "148.00", "132.00")], ["soyabean oil"]),
    ("Dhara Mustard Oil", "Dhara", "Oils & Ghee", [("1L", "175.00", "156.00")], ["mustard oil", "kadugu ennai"]),
    ("Saffola Active Oil", "Saffola", "Oils & Ghee", [("1L", "185.00", "165.00")], ["saffola active"]),
    ("Sunfeast Dark Fantasy", "Sunfeast", "Biscuits", [("75g", "40.00", "34.00"), ("300g", "150.00", "128.00")], ["dark fantasy"]),
    ("Britannia NutriChoice Digestive", "Britannia", "Biscuits", [("100g", "25.00", "21.00"), ("250g", "58.00", "49.00")], ["digestive biscuit"]),
    ("Britannia Little Hearts", "Britannia", "Biscuits", [("75g", "25.00", "21.00")], ["little hearts"]),
    ("Parle Monaco Salted", "Parle", "Biscuits", [("75g", "15.00", "12.50"), ("200g", "40.00", "34.00")], ["monaco"]),
    ("Parle Krackjack", "Parle", "Biscuits", [("75g", "15.00", "12.50"), ("200g", "40.00", "34.00")], ["krackjack"]),
    ("Sunfeast Mom's Magic Cashew", "Sunfeast", "Biscuits", [("100g", "20.00", "17.00"), ("200g", "45.00", "38.00")], ["moms magic"]),
    ("Bingo Mad Angles Achaari", "Bingo", "Snacks", [("36g", "10.00", "8.20"), ("72g", "20.00", "16.50")], ["mad angles", "bingo"]),
    ("Act II Butter Popcorn", "Act II", "Snacks", [("30g", "10.00", "8.20"), ("90g", "35.00", "29.00")], ["popcorn"]),
    ("Sprite Lemon Lime", "Sprite", "Beverages", [("250ml", "20.00", "17.00"), ("750ml", "45.00", "38.50"), ("2.25L", "99.00", "85.00")], ["sprite"]),
    ("Coca-Cola", "Coca-Cola", "Beverages", [("250ml", "20.00", "17.00"), ("750ml", "45.00", "38.50"), ("2.25L", "99.00", "85.00")], ["coke", "coca cola"]),
    ("Thums Up", "Thums Up", "Beverages", [("250ml", "20.00", "17.00"), ("750ml", "45.00", "38.50")], ["thums up"]),
    ("Frooti Mango", "Frooti", "Beverages", [("160ml", "10.00", "8.50"), ("250ml", "20.00", "17.00"), ("1.2L", "75.00", "64.00")], ["frooti"]),
    ("Paper Boat Aamras", "Paper Boat", "Beverages", [("250ml", "35.00", "29.50")], ["paper boat"]),
    ("Amul Kool Cafe", "Amul", "Beverages", [("200ml", "25.00", "21.00")], ["amul kool"]),
    ("Amul Lassi", "Amul", "Beverages", [("200ml", "20.00", "17.00")], ["lassi"]),
    ("Patanjali Dant Kanti", "Patanjali", "Personal Care", [("100g", "55.00", "47.00"), ("200g", "105.00", "90.00")], ["dant kanti"]),
    ("Dabur Red Paste", "Dabur", "Personal Care", [("100g", "60.00", "51.00"), ("200g", "115.00", "98.00")], ["dabur red"]),
    ("Sensodyne Fresh Mint", "Sensodyne", "Personal Care", [("75g", "145.00", "124.00"), ("150g", "250.00", "215.00")], ["sensodyne"]),
    ("Sunsilk Black Shine", "Sunsilk", "Personal Care", [("180ml", "140.00", "119.00"), ("340ml", "250.00", "212.00")], ["sunsilk"]),
    ("Pantene Hair Fall Control", "Pantene", "Personal Care", [("180ml", "165.00", "140.00"), ("340ml", "295.00", "250.00")], ["pantene"]),
    ("Nivea Soft Cream", "Nivea", "Personal Care", [("50ml", "110.00", "94.00"), ("100ml", "210.00", "178.00")], ["nivea"]),
    ("Vaseline Petroleum Jelly", "Vaseline", "Personal Care", [("42g", "55.00", "47.00"), ("85g", "99.00", "84.00")], ["vaseline"]),
    ("Ponds Dreamflower Talc", "Ponds", "Personal Care", [("100g", "115.00", "98.00"), ("200g", "210.00", "178.00")], ["ponds powder"]),
    ("Cinthol Original Soap", "Cinthol", "Personal Care", [("100g", "40.00", "34.00"), ("4x100g", "150.00", "128.00")], ["cinthol"]),
    ("Mysore Sandal Soap", "Mysore Sandal", "Personal Care", [("75g", "52.00", "44.00"), ("150g", "98.00", "83.00")], ["mysore sandal"]),
    ("Medimix Classic 18 Herbs", "Medimix", "Personal Care", [("125g", "45.00", "38.00"), ("4x125g", "168.00", "142.00")], ["medimix"]),
    ("Pampers Active Baby Pants M", "Pampers", "Baby Care", [("20pcs", "349.00", "298.00"), ("42pcs", "699.00", "595.00")], ["pampers", "diapers"]),
    ("MamyPoko Pants Standard L", "MamyPoko", "Baby Care", [("20pcs", "320.00", "274.00")], ["mamypoko"]),
    ("Johnson's Baby Soap", "Johnson's", "Baby Care", [("75g", "58.00", "49.00"), ("150g", "105.00", "89.00")], ["baby soap"]),
    ("Johnson's Baby Powder", "Johnson's", "Baby Care", [("100g", "95.00", "81.00"), ("200g", "175.00", "149.00")], ["baby powder"]),
    ("Cerelac Wheat Apple", "Nestle", "Baby Care", [("300g", "275.00", "238.00")], ["cerelac"]),
    ("Wheel Active 2-in-1", "Wheel", "Home Care", [("500g", "35.00", "29.50"), ("1kg", "68.00", "58.00")], ["wheel powder"]),
    ("Ujala Supreme Fabric Whitener", "Ujala", "Home Care", [("75ml", "36.00", "30.50"), ("250ml", "98.00", "83.00")], ["ujala", "neel"]),
    ("Colin Glass Cleaner", "Colin", "Home Care", [("250ml", "65.00", "55.00"), ("500ml", "112.00", "95.00")], ["colin"]),
    ("Odonil Room Freshener", "Odonil", "Home Care", [("50g", "55.00", "46.50"), ("75g", "78.00", "66.00")], ["odonil"]),
    ("Scotch-Brite Scrub Pad", "Scotch-Brite", "Home Care", [("1pc", "20.00", "16.50"), ("3pcs", "55.00", "46.00")], ["scotch brite", "scrub pad"]),
    ("Cycle Pure Agarbatti", "Cycle", "Pooja Needs", [("100g", "55.00", "46.00"), ("200g", "105.00", "88.00")], ["agarbatti", "oopuvathi"]),
    ("Mangaldeep Camphor", "Mangaldeep", "Pooja Needs", [("50g", "65.00", "54.00"), ("100g", "125.00", "105.00")], ["karpooram", "camphor"]),
    ("Gopuram Turmeric Kumkum", "Gopuram", "Pooja Needs", [("50g", "25.00", "20.00")], ["kumkum", "manjal"]),
    ("Cashew Nuts Whole W320", "Unbranded", "Dry Fruits", [("100g", "115.00", "96.00"), ("250g", "275.00", "232.00")], ["mundhiri", "kaju", "cashew"]),
    ("Almonds California", "Unbranded", "Dry Fruits", [("100g", "110.00", "92.00"), ("250g", "265.00", "224.00")], ["badam", "almonds"]),
    ("Raisins Green", "Unbranded", "Dry Fruits", [("100g", "48.00", "40.00"), ("250g", "115.00", "96.00")], ["dhiratchai", "kishmish", "raisins"]),
    ("Cardamom Green", "Unbranded", "Spices", [("25g", "85.00", "72.00"), ("50g", "165.00", "140.00")], ["elakkai", "elaichi", "cardamom"]),
    ("Cloves Whole", "Unbranded", "Spices", [("25g", "38.00", "31.00"), ("50g", "72.00", "60.00")], ["krambu", "laung", "cloves"]),
    ("Cinnamon Sticks", "Unbranded", "Spices", [("50g", "35.00", "29.00")], ["pattai", "dalchini", "cinnamon"]),
    ("Fennel Seeds", "Unbranded", "Spices", [("100g", "42.00", "35.00")], ["sombu", "saunf", "fennel"]),
    ("Dry Red Chilli Guntur", "Unbranded", "Spices", [("250g", "85.00", "72.00"), ("500g", "165.00", "140.00")], ["kaindha milagai", "red chilli"]),
    ("Coriander Seeds Whole", "Unbranded", "Spices", [("250g", "58.00", "48.00")], ["dhaniya", "malli"]),
    ("Gingelly Seeds Black", "Unbranded", "Spices", [("100g", "32.00", "26.00")], ["ellu", "til"]),
    ("Groundnut Raw", "Unbranded", "Pulses", [("500g", "82.00", "70.00"), ("1kg", "158.00", "136.00")], ["verkadalai", "peanuts"]),
    ("Green Peas Dry", "Unbranded", "Pulses", [("500g", "65.00", "55.00")], ["pattani", "dry peas"]),
    ("Rajma Red", "Unbranded", "Pulses", [("500g", "88.00", "75.00"), ("1kg", "170.00", "146.00")], ["rajma", "kidney beans"]),
    ("Sabudana Sago", "Unbranded", "Rice & Grains", [("500g", "55.00", "46.00")], ["javvarisi", "sabudana"]),
    ("Ragi Flour", "24 Mantra", "Flour", [("500g", "48.00", "40.00"), ("1kg", "92.00", "78.00")], ["kezhvaragu maavu", "ragi flour"]),
    ("Wheat Rava Samba", "Naga", "Flour", [("500g", "45.00", "38.00"), ("1kg", "86.00", "73.00")], ["godhumai rava", "samba rava"]),
    ("Appalam Popular", "Popular", "Ready Mix", [("100g", "35.00", "29.00"), ("200g", "65.00", "54.00")], ["appalam", "papad"]),
    ("Lijjat Papad", "Lijjat", "Ready Mix", [("200g", "68.00", "57.00")], ["lijjat papad"]),
    ("Aachi Mango Pickle", "Aachi", "Pickles", [("100g", "32.00", "26.50"), ("300g", "85.00", "71.00")], ["oorugai", "mango pickle"]),
    ("Priya Gongura Pickle", "Priya", "Pickles", [("300g", "95.00", "80.00")], ["gongura pickle"]),
    ("Kissan Fresh Tomato Ketchup", "Kissan", "Spreads", [("200g", "55.00", "46.50"), ("500g", "115.00", "98.00"), ("950g", "185.00", "158.00")], ["tomato sauce", "ketchup"]),
    ("Maggi Hot & Sweet Sauce", "Maggi", "Spreads", [("500g", "130.00", "110.00")], ["maggi sauce"]),
    ("Amul Cheese Slices", "Amul", "Dairy", [("100g", "85.00", "74.00"), ("200g", "145.00", "126.00")], ["cheese slices"]),
    ("Britannia Milk Bikis", "Britannia", "Biscuits", [("100g", "15.00", "12.50"), ("250g", "40.00", "34.00")], ["milk bikis"]),
    ("Sunfeast Bounce Orange", "Sunfeast", "Biscuits", [("75g", "10.00", "8.40")], ["bounce biscuit"]),
    ("5 Star Chocolate", "Cadbury", "Confectionery", [("22g", "10.00", "8.40"), ("40g", "20.00", "17.00")], ["5 star"]),
    ("KitKat", "Nestle", "Confectionery", [("18g", "15.00", "12.60"), ("38g", "30.00", "25.50")], ["kitkat"]),
    ("Eclairs Pouch", "Cadbury", "Confectionery", [("200g", "60.00", "50.00")], ["eclairs"]),
    ("Center Fresh Mint", "Perfetti", "Confectionery", [("30pcs", "30.00", "25.00")], ["center fresh"]),
    ("Halls Menthol", "Mondelez", "Confectionery", [("20pcs", "25.00", "21.00")], ["halls"]),
    ("Glucon-D Regular", "Zydus", "Beverages", [("200g", "75.00", "64.00"), ("500g", "165.00", "141.00")], ["glucon d"]),
    ("Tang Orange", "Mondelez", "Beverages", [("100g", "35.00", "29.50"), ("500g", "145.00", "124.00")], ["tang"]),
    ("Rasna Insta Orange", "Rasna", "Beverages", [("500g", "120.00", "102.00")], ["rasna"]),
    ("Eveready AA Batteries", "Eveready", "Household", [("4pcs", "72.00", "60.00")], ["battery", "aa cell"]),
    ("Duracell AAA Batteries", "Duracell", "Household", [("4pcs", "140.00", "118.00")], ["aaa battery"]),
    ("Fevikwik Instant Glue", "Pidilite", "Household", [("1g", "10.00", "8.00")], ["fevikwik"]),
    ("Cycle Matchbox", "Cycle", "Household", [("10pcs", "20.00", "16.00")], ["theepetti", "matchbox"]),
]


def build_master_skus() -> list[SeedSKU]:
    """Expand curated product families into 300+ distinct Master SKUs."""
    skus: list[SeedSKU] = []
    for base_name, brand, category, variants, aliases in FMCG_FAMILIES:
        for unit_size, mrp_str, wholesale_str in variants:
            canonical = f"{base_name} {unit_size}"
            sku_id = str(uuid.uuid5(CLUSTER_NAMESPACE, f"sku:{canonical.lower()}"))
            skus.append(
                SeedSKU(
                    id=sku_id,
                    canonical_name=canonical,
                    brand=brand,
                    category=category,
                    unit_size=unit_size,
                    mrp=mrp_str,
                    wholesale_est=wholesale_str,
                    aliases=aliases,
                )
            )
    return skus


def build_shop_inventories(shops: list[SeedShop], skus: list[SeedSKU]) -> list[SeedInventory]:
    """Generate realistic inventory across the 5 Triplicane shops.

    Key demo invariant (T1.3):
    - Senthil Stores (`senthil-stores`) has `Aavin Full Cream Milk 1L` at `stock_qty = 0.00`.
    - Murugan Provision Store (`murugan-provision`, ~180m away) has `Aavin Full Cream Milk 1L` stocked (`18.00`).
    """
    inventories: list[SeedInventory] = []
    for shop_idx, shop in enumerate(shops):
        for sku_idx, sku in enumerate(skus):
            is_aavin_1l = sku.canonical_name == "Aavin Full Cream Milk 1L"

            if shop.slug == "senthil-stores" and is_aavin_1l:
                stock_qty = Decimal("0.00")
            elif shop.slug == "murugan-provision" and is_aavin_1l:
                stock_qty = Decimal("18.00")
            elif is_aavin_1l:
                stock_qty = Decimal("10.00")
            else:
                # Deterministic realistic availability (~80% stocked per shop, 100% across cluster)
                if (sku_idx + shop_idx) % 5 == 0:
                    stock_qty = Decimal("0.00")
                else:
                    stock_qty = Decimal(str(5 + ((sku_idx * 3 + shop_idx * 7) % 30))) + Decimal("0.00")

            # Flag ~10% of stocked partner items as clear_slow_stock for priority Mesh routing
            clear_slow = (
                shop_idx > 0
                and stock_qty > Decimal("0.00")
                and (sku_idx + shop_idx) % 11 == 0
            )

            inv_id = str(uuid.uuid5(CLUSTER_NAMESPACE, f"inv:{shop.id}:{sku.id}"))
            inventories.append(
                SeedInventory(
                    id=inv_id,
                    shop_id=shop.id,
                    sku_id=sku.id,
                    stock_qty=f"{stock_qty:.2f}",
                    selling_price=sku.mrp,
                    wholesale_cost=sku.wholesale_est,
                    clear_slow_stock=clear_slow,
                )
            )
    return inventories


def build_customers_and_khata(shops: list[SeedShop]) -> tuple[list[SeedCustomer], list[SeedKhataAccount]]:
    """Create 3 Triplicane household customers with Khata accounts at Senthil Stores."""
    raw_customers = [
        ("Priya Sundaram", "+919840200001", "14, Car Street, Triplicane, Chennai 600005", "2000.00", "420.00"),
        ("Karthik Raja", "+919840200002", "28, Big Street, Triplicane, Chennai 600005", "1500.00", "185.00"),
        ("Meenakshi Iyer", "+919840200003", "7, Peyalwar Koil St, Triplicane, Chennai 600005", "3000.00", "650.00"),
    ]
    senthil_id = shops[0].id
    customers: list[SeedCustomer] = []
    accounts: list[SeedKhataAccount] = []
    for name, phone, address, limit, balance in raw_customers:
        cust_id = str(uuid.uuid5(CLUSTER_NAMESPACE, f"customer:{phone}"))
        acct_id = str(uuid.uuid5(CLUSTER_NAMESPACE, f"khata:{senthil_id}:{cust_id}"))
        customers.append(SeedCustomer(id=cust_id, name=name, phone=phone, address=address))
        accounts.append(
            SeedKhataAccount(
                id=acct_id,
                shop_id=senthil_id,
                customer_id=cust_id,
                credit_limit=limit,
                current_balance=balance,
            )
        )
    return customers, accounts


def generate_seed_bundle() -> dict[str, Any]:
    """Build the complete deterministic seed payload."""
    shops = build_triplicane_shops()
    skus = build_master_skus()
    inventories = build_shop_inventories(shops, skus)
    customers, khata_accounts = build_customers_and_khata(shops)
    return {
        "cluster_id": str(CLUSTER_ID),
        "shops": [asdict(s) for s in shops],
        "master_skus": [asdict(k) for k in skus],
        "shop_inventory": [asdict(i) for i in inventories],
        "customers": [asdict(c) for c in customers],
        "khata_accounts": [asdict(a) for a in khata_accounts],
    }


def write_json_snapshot(bundle: dict[str, Any], path: Path = DEFAULT_SNAPSHOT_PATH) -> Path:
    """Persist seed data to JSON for offline demo fallback and tests."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(bundle, indent=2), encoding="utf-8")
    return path


async def seed_postgres(bundle: dict[str, Any], database_url: str) -> None:
    """Upsert seed bundle into Supabase PostgreSQL via asyncpg."""
    import asyncpg

    conn = await asyncpg.connect(database_url)
    try:
        async with conn.transaction():
            await conn.executemany(
                """
                INSERT INTO shops (id, slug, name, owner_name, phone, upi_vpa, lat, lng, cluster_id, trust_score, reciprocity_ratio, is_active)
                VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9::uuid, $10, $11::numeric, $12)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    lat = EXCLUDED.lat,
                    lng = EXCLUDED.lng,
                    trust_score = EXCLUDED.trust_score,
                    is_active = EXCLUDED.is_active
                """,
                [
                    (
                        s["id"], s["slug"], s["name"], s["owner_name"], s["phone"],
                        s["upi_vpa"], s["lat"], s["lng"], s["cluster_id"],
                        s["trust_score"], Decimal(s["reciprocity_ratio"]), s["is_active"],
                    )
                    for s in bundle["shops"]
                ],
            )

            await conn.executemany(
                """
                INSERT INTO master_skus (id, canonical_name, brand, category, unit_size, mrp, wholesale_est, aliases)
                VALUES ($1::uuid, $2, $3, $4, $5, $6::numeric, $7::numeric, $8)
                ON CONFLICT (id) DO UPDATE SET
                    mrp = EXCLUDED.mrp,
                    wholesale_est = EXCLUDED.wholesale_est,
                    aliases = EXCLUDED.aliases
                """,
                [
                    (
                        k["id"], k["canonical_name"], k["brand"], k["category"],
                        k["unit_size"], Decimal(k["mrp"]), Decimal(k["wholesale_est"]), k["aliases"],
                    )
                    for k in bundle["master_skus"]
                ],
            )

            await conn.executemany(
                """
                INSERT INTO shop_inventory (id, shop_id, sku_id, stock_qty, selling_price, wholesale_cost, clear_slow_stock, is_published)
                VALUES ($1::uuid, $2::uuid, $3::uuid, $4::numeric, $5::numeric, $6::numeric, $7, $8)
                ON CONFLICT (shop_id, sku_id) DO UPDATE SET
                    stock_qty = EXCLUDED.stock_qty,
                    selling_price = EXCLUDED.selling_price,
                    wholesale_cost = EXCLUDED.wholesale_cost,
                    clear_slow_stock = EXCLUDED.clear_slow_stock
                """,
                [
                    (
                        i["id"], i["shop_id"], i["sku_id"], Decimal(i["stock_qty"]),
                        Decimal(i["selling_price"]), Decimal(i["wholesale_cost"]),
                        i["clear_slow_stock"], i["is_published"],
                    )
                    for i in bundle["shop_inventory"]
                ],
            )

            await conn.executemany(
                """
                INSERT INTO customers (id, name, phone, address)
                VALUES ($1::uuid, $2, $3, $4)
                ON CONFLICT (id) DO NOTHING
                """,
                [(c["id"], c["name"], c["phone"], c["address"]) for c in bundle["customers"]],
            )

            await conn.executemany(
                """
                INSERT INTO khata_accounts (id, shop_id, customer_id, credit_limit, current_balance)
                VALUES ($1::uuid, $2::uuid, $3::uuid, $4::numeric, $5::numeric)
                ON CONFLICT (shop_id, customer_id) DO NOTHING
                """,
                [
                    (
                        a["id"], a["shop_id"], a["customer_id"],
                        Decimal(a["credit_limit"]), Decimal(a["current_balance"]),
                    )
                    for a in bundle["khata_accounts"]
                ],
            )
    finally:
        await conn.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed KiranaPulse Chennai cluster.")
    parser.add_argument("--json-only", action="store_true", help="Only write the local JSON snapshot.")
    args = parser.parse_args()

    bundle = generate_seed_bundle()
    snapshot_path = write_json_snapshot(bundle)
    print(
        f"Generated {len(bundle['shops'])} Triplicane shops, "
        f"{len(bundle['master_skus'])} master SKUs, "
        f"{len(bundle['shop_inventory'])} inventory rows -> {snapshot_path}"
    )

    db_url = os.getenv("DATABASE_URL") or settings.database_url
    if not args.json_only and db_url:
        asyncio.run(seed_postgres(bundle, db_url))
        print("Seeded Supabase PostgreSQL successfully.")
    elif not args.json_only:
        print("DATABASE_URL not set; skipped live Postgres upsert (JSON snapshot ready).")


if __name__ == "__main__":
    main()
