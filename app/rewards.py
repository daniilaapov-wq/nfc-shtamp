from dataclasses import dataclass

from sqlalchemy import func, literal, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.orm import Session

from .models import DrinkGift, User

PAID_DRINKS_PER_GIFT = 4
MAX_GIFT_NUMBER = (2**63 - 1) // PAID_DRINKS_PER_GIFT


@dataclass(frozen=True)
class CoffeeRewards:
    purchased: int
    issued: int

    @property
    def available(self) -> int:
        return max(0, self.purchased // PAID_DRINKS_PER_GIFT - self.issued)

    @property
    def progress(self) -> int:
        if self.available:
            return PAID_DRINKS_PER_GIFT
        return self.purchased % PAID_DRINKS_PER_GIFT

    @property
    def remaining(self) -> int:
        return PAID_DRINKS_PER_GIFT - self.progress


def get_rewards(db: Session, user: User) -> CoffeeRewards:
    issued = db.scalar(select(func.count()).select_from(DrinkGift).where(DrinkGift.user_id == user.id))
    return CoffeeRewards(user.total_stamps, issued)


def customers_with_rewards(db: Session) -> list[tuple[User, CoffeeRewards]]:
    gifts = (
        select(DrinkGift.user_id, func.count().label("issued"))
        .group_by(DrinkGift.user_id)
        .subquery()
    )
    rows = db.execute(
        select(User, func.coalesce(gifts.c.issued, 0))
        .outerjoin(gifts, gifts.c.user_id == User.id)
        .order_by(User.created_at.desc())
    )
    return [(user, CoffeeRewards(user.total_stamps, issued)) for user, issued in rows]


def issue_gift(db: Session, user_id: str, number: int) -> bool:
    next_number = (
        select(func.coalesce(func.max(DrinkGift.number), 0) + 1)
        .where(DrinkGift.user_id == user_id)
        .scalar_subquery()
    )
    # Check eligibility and record the next gift in one write. Repeating the same
    # form can never issue a second gift, even when the customer has another available.
    eligible = select(User.id, literal(number)).where(
        User.id == user_id,
        User.total_stamps >= number * PAID_DRINKS_PER_GIFT,
        next_number == number,
    )
    result = db.execute(
        insert(DrinkGift)
        .from_select([DrinkGift.user_id, DrinkGift.number], eligible)
        .on_conflict_do_nothing(index_elements=[DrinkGift.user_id, DrinkGift.number])
    )
    db.commit()
    return result.rowcount == 1
