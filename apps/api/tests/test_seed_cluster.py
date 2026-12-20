from decimal import Decimal

from scripts.seed_chennai_cluster import (
    generate_seed_bundle,
    haversine_meters,
)


def test_seed_sku_count_and_pricing() -> None:
    bundle = generate_seed_bundle()
    skus = bundle["master_skus"]
    assert 300 <= len(skus) <= 500, f"Expected 300-500 SKUs, got {len(skus)}"

    for sku in skus:
        mrp = Decimal(sku["mrp"])
        wholesale = Decimal(sku["wholesale_est"])
        assert mrp > Decimal("0.00")
        assert wholesale > Decimal("0.00")
        assert mrp > wholesale


def test_triplicane_cluster_within_1km_and_aavin_milk_relay() -> None:
    bundle = generate_seed_bundle()
    shops = bundle["shops"]
    assert len(shops) == 5

    senthil = next(s for s in shops if s["slug"] == "senthil-stores")
    murugan = next(s for s in shops if s["slug"] == "murugan-provision")

    # All partner shops must be within 1,000 meters of Senthil Stores
    for shop in shops:
        dist = haversine_meters(senthil["lat"], senthil["lng"], shop["lat"], shop["lng"])
        assert dist <= 1000.0, f"{shop['name']} is {dist:.1f}m away (> 1000m)"

    # Murugan Provision Store must be ~180m away (allow 150m-210m)
    murugan_dist = haversine_meters(senthil["lat"], senthil["lng"], murugan["lat"], murugan["lng"])
    assert 150.0 <= murugan_dist <= 210.0, f"Expected ~180m, got {murugan_dist:.1f}m"

    # Aavin Full Cream Milk 1L: out of stock at Senthil Stores, stocked at Murugan Provision
    aavin_1l = next(
        k for k in bundle["master_skus"] if k["canonical_name"] == "Aavin Full Cream Milk 1L"
    )
    inv_by_shop = {
        (i["shop_id"], i["sku_id"]): Decimal(i["stock_qty"])
        for i in bundle["shop_inventory"]
    }
    assert inv_by_shop[(senthil["id"], aavin_1l["id"])] == Decimal("0.00")
    assert inv_by_shop[(murugan["id"], aavin_1l["id"])] > Decimal("0.00")
