import { IdeaCard } from '../IdeaCard'
import kitchenImage from '@assets/generated_images/Kitchen_renovation_idea_0f07d8bf.png'
import bathroomImage from '@assets/generated_images/Bathroom_renovation_idea_79a7ffd6.png'
import livingRoomImage from '@assets/generated_images/Living_room_renovation_idea_fd1c5eb6.png'

export default function IdeaCardExample() {
  return (
    <div className="columns-1 md:columns-2 lg:columns-3 gap-4">
      <IdeaCard
        id="kitchen-remodel"
        title="Modern Kitchen Remodel"
        description="Complete kitchen renovation with marble countertops, white cabinets, and brass fixtures for a contemporary look."
        imageUrl={kitchenImage}
        status="approved"
        votes={24}
        estimatedCost={35000}
        rooms={["Kitchen", "Dining"]}
      />
      <IdeaCard
        id="bathroom-spa"
        title="Luxury Spa Bathroom"
        description="Transform the master bathroom into a spa-like retreat with freestanding tub and modern fixtures."
        imageUrl={bathroomImage}
        status="in-progress"
        votes={18}
        estimatedCost={22000}
        rooms={["Master Bath"]}
      />
      <IdeaCard
        id="living-room-builtin"
        title="Built-in Living Room Shelving"
        description="Custom built-in shelving and fireplace surround to maximize storage and create a cozy atmosphere."
        imageUrl={livingRoomImage}
        status="pending"
        votes={12}
        estimatedCost={8500}
        rooms={["Living Room"]}
      />
    </div>
  )
}
