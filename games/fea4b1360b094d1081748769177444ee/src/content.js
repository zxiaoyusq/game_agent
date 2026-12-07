(() => {
  'use strict';
  const chains = {
    glass: ['Sea Shard', 'Tumbled Glass', 'Glass Charm', 'Tide Mosaic', 'Beacon Lantern'],
    wood: ['Drift Twig', 'Sanded Slat', 'Joined Frame', 'Driftwood Seat', 'Shore Arbor'],
    plant: ['Salt Seed', 'Dune Sprout', 'Herb Pot', 'Planter Crate', 'Coastal Trellis']
  };
  const supplies = {
    glass: {name:'Sea Glass Supply', short:'Sea Glass', after:0},
    wood: {name:'Driftwood Supply', short:'Driftwood', after:1},
    plant: {name:'Seed Supply', short:'Seeds', after:3}
  };
  const areas = [
    {id:'porch', name:'Tidegate Porch', line:'The first welcome from the shore.', projects:[['Patch the Gate',12],['Lay the Shell Path',8],['Hang the Shade',10]]},
    {id:'walk', name:'Saltwind Walk', line:'A garden for the creatures of the bay.', projects:[['Level the Beds',16],['Mend the Trellis',20],['Set the Birdbath',24]]},
    {id:'terrace', name:'Sunset Terrace', line:'Somewhere to sit while the tide turns.', projects:[['Reset the Terrace',30],['Build the Seat',38],['Light the Cove',48]]}
  ].map(a=>({...a,projects:a.projects.map(([name,cost],i)=>({id:`${a.id}.${i+1}`, name,cost}))}));
  const projects=areas.flatMap(a=>a.projects);
  const orderRows = [
    ['intro','A Little Light','Mina',12,['glass',2]],
    ['help','Helping Hand','Nell',2,['glass',1]],
    ['porch-glass','Pocket of Sea Glass','Mina',8,['glass',2]],
    ['porch-wood','A Slat for the Shed','Theo',10,['wood',2]],
    ['walk-plant','First Green Shoots','Nell',16,['plant',2]],
    ['walk-wood','Frame for the Vines','Theo',20,['wood',3]],
    ['walk-pair','A Gift for the Garden','Mina',24,['glass',3],['plant',2]],
    ['terrace-pair','Tea on the Terrace','Nell',30,['plant',3],['wood',2]],
    ['terrace-wood','A Seat by the Sea','Theo',38,['wood',4]],
    ['terrace-glow','Colors of the Cove','Mina',48,['glass',4],['plant',3]],
    ['beacon','Beacon Request','Mina',72,['glass',5]]
  ];
  const orderTemplates=Object.fromEntries(orderRows.map(([id,name,person,coins,...needs])=>[id,{name,person,coins,needs}]));
  const regionalOrderPools=[['porch-glass','porch-wood'],['walk-plant','walk-wood','walk-pair'],['terrace-pair','terrace-wood','terrace-glow']];
  const milestones=[{id:'first-order',name:'First Delivery'},{id:'first-repair',name:'First Repair'},{id:'restored',name:'Courtyard Restored'}];
  globalThis.TideContent={chains,supplies,areas,projects,orderTemplates,regionalOrderPools,milestones,version:1,cols:6,rows:5,maxEnergy:20,period:30000};
})();
